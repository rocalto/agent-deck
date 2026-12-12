import type { AgentStore } from "../core/store";
import type { AgentStatus } from "../core/types";
import { parseSession } from "./session";
import { contextPercent, lastUsage, type Usage } from "./transcript";

export interface SignalReaderDeps {
	store: AgentStore;
	/** The Claude process in a terminal (`herdr-core get <t> --json` → foreground.pid), or null. */
	foregroundPid(terminal: string): Promise<number | null>;
	/** Text of `<home>/.claude/sessions/<pid>.json`; rejects when missing. */
	readSession(pid: number): Promise<string>;
	/** Path of `<sessionId>.jsonl` under `<home>/.claude/projects/*`, or null. */
	findTranscript(sessionId: string): Promise<string | null>;
	/** Bytes from `from` to the end as text, with the file's size. `from` < 0 means "the last 262144 bytes". */
	readFrom(path: string, from: number): Promise<{ text: string; size: number }>;
	pollMs?: number; // 5000
}

/** Where reading a terminal's transcript left off. */
interface Cursor {
	path: string;
	offset: number;
	/** Text after the last newline, held until the rest of its line arrives. */
	tail: string;
	usage: Usage | null;
}

/** The pid last asked of Herdr for a terminal, and the agent's status at that time. */
interface KnownPid {
	pid: number;
	status: AgentStatus | undefined;
}

/** Keeps each Claude agent's context use in the store, read from Claude Code's own session and transcript files. */
export class SignalReader {
	private cursors = new Map<string, Cursor>();
	private statuses = new Map<string, string>();
	/** Per terminal, the Claude process, reused until the status changes or its session file no longer matches. */
	private pids = new Map<string, KnownPid>();
	/** Per terminal, the refresh in progress; the next one waits for it so cursors never race. */
	private pending = new Map<string, Promise<void>>();
	private timer: ReturnType<typeof setInterval> | null = null;
	private unsubscribe: (() => void) | null = null;

	constructor(private deps: SignalReaderDeps) {}

	start(): void {
		if (this.timer) return;
		this.unsubscribe = this.deps.store.onChange(() => this.onStoreChange());
		this.timer = setInterval(() => this.poll(), this.deps.pollMs ?? 5000);
		this.onStoreChange();
	}

	stop(): void {
		if (this.timer) clearInterval(this.timer);
		this.timer = null;
		this.unsubscribe?.();
		this.unsubscribe = null;
		this.statuses.clear();
		this.pids.clear();
	}

	refresh(terminalId: string): Promise<void> {
		const prev = this.pending.get(terminalId) ?? Promise.resolve();
		const next = prev.then(() => this.read(terminalId));
		this.pending.set(terminalId, next);
		void next.finally(() => {
			if (this.pending.get(terminalId) === next) this.pending.delete(terminalId);
		});
		return next;
	}

	/** A Claude agent seen for the first time or with a new status is read now. */
	private onStoreChange(): void {
		const seen = new Set<string>();
		for (const a of this.deps.store.agents()) {
			if (a.kind !== "claude") continue;
			seen.add(a.terminalId);
			if (this.statuses.get(a.terminalId) === a.status) continue;
			this.statuses.set(a.terminalId, a.status);
			void this.refresh(a.terminalId);
		}
		for (const id of [...this.statuses.keys()]) {
			if (seen.has(id)) continue;
			this.statuses.delete(id);
			this.cursors.delete(id);
			this.pids.delete(id);
		}
	}

	private poll(): void {
		for (const a of this.deps.store.agents()) if (a.kind === "claude" && a.status === "working") void this.refresh(a.terminalId);
	}

	private async read(terminalId: string): Promise<void> {
		if (this.deps.store.byTerminalId(terminalId)?.kind !== "claude") return;
		let context: number | null = null;
		try {
			context = await this.readContext(terminalId);
		} catch {
			// any failure shows no mark
		}
		this.deps.store.applyContext(terminalId, context);
	}

	/**
	 * Resolves session → transcript every time, so a new session in the same process is followed.
	 * The pid comes from the cache unless the status changed or its session file is gone or not its own; then Herdr is asked once more.
	 */
	private async readContext(terminalId: string): Promise<number | null> {
		const status = this.deps.store.byTerminalId(terminalId)?.status;
		const known = this.pids.get(terminalId);
		let session = known && known.status === status ? await this.sessionOf(known.pid).catch(() => null) : null;
		if (!session) {
			const pid = await this.deps.foregroundPid(terminalId);
			if (pid === null) {
				this.pids.delete(terminalId);
				return null;
			}
			this.pids.set(terminalId, { pid, status });
			session = await this.sessionOf(pid);
		}
		if (!session) return null;
		const path = await this.deps.findTranscript(session.sessionId);
		if (!path) return null;

		const prev = this.cursors.get(terminalId);
		let cur: Cursor | null = null;
		let chunk = "";
		if (prev?.path === path) {
			const { text, size } = await this.deps.readFrom(path, prev.offset);
			if (size >= prev.offset) {
				cur = { ...prev, offset: size };
				chunk = prev.tail + text;
			}
		}
		if (!cur) {
			const { text, size } = await this.deps.readFrom(path, -1);
			// A read that starts mid-file starts mid-line.
			chunk = Buffer.byteLength(text) < size ? text.slice(text.indexOf("\n") + 1 || text.length) : text;
			cur = { path, offset: size, tail: "", usage: null };
		}

		const end = chunk.lastIndexOf("\n") + 1;
		cur.tail = chunk.slice(end);
		cur.usage = lastUsage(chunk.slice(0, end), cur.usage);
		this.cursors.set(terminalId, cur);
		return contextPercent(cur.usage);
	}

	private async sessionOf(pid: number): Promise<{ sessionId: string } | null> {
		return parseSession(await this.deps.readSession(pid), pid);
	}
}
