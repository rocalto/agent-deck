import type { Readable } from "node:stream";
import type { AgentStore } from "../core/store";
import { type AppLayout, activeTerminal, type CoreTerminal, toSnapshot } from "./model";

/** The parts of a child process we use (`herdr-core events --json`). */
export interface EventsProcess {
	stdout: Readable | null;
	on(event: "exit", fn: (code: number | null) => void): unknown;
	on(event: "error", fn: (err: Error) => void): unknown;
	kill(): boolean;
}

export interface HerdrCoreClientOptions {
	store: AgentStore;
	spawnEvents: () => EventsProcess;
	/** `Herdr ls` parsed; rejects when the app isn't running. */
	readLayout: () => Promise<AppLayout>;
	backoffMs?: { min: number; max: number };
	focusPollMs?: number;
}

/** Keeps an AgentStore in sync with Herdr Core's live event feed and Herdr.app's shown terminal. */
export class HerdrCoreClient {
	private readonly opts: Required<HerdrCoreClientOptions>;
	private proc?: EventsProcess;
	private terminals = new Map<string, CoreTerminal>();
	private stopped = true;
	private delay: number;
	private reconnectTimer?: NodeJS.Timeout;
	private focusTimer?: NodeJS.Timeout;
	private lastActive: string | null | undefined;
	/** Layout reads are numbered as they start; a read older than the last applied one is stale. */
	private readsStarted = 0;
	private lastAppliedRead = 0;

	constructor(opts: HerdrCoreClientOptions) {
		this.opts = { backoffMs: { min: 1000, max: 10_000 }, focusPollMs: 1500, ...opts };
		this.delay = this.opts.backoffMs.min;
	}

	start(): void {
		if (!this.stopped) return;
		this.stopped = false;
		this.connect();
		this.focusTimer = setInterval(() => void this.pollFocus(false), this.opts.focusPollMs);
		void this.pollFocus(false);
	}

	stop(): void {
		this.stopped = true;
		clearTimeout(this.reconnectTimer);
		clearInterval(this.focusTimer);
		const p = this.proc;
		this.proc = undefined;
		p?.kill();
	}

	/** Re-read which terminal Herdr.app is showing, right now. */
	refresh(): Promise<void> {
		return this.pollFocus(true);
	}

	private connect(): void {
		if (this.stopped) return;
		let proc: EventsProcess;
		try {
			proc = this.opts.spawnEvents();
		} catch {
			return this.lost();
		}
		this.proc = proc;
		const onEnd = () => {
			if (this.proc !== proc) return;
			this.proc = undefined;
			this.lost();
		};
		proc.on("exit", onEnd);
		proc.on("error", onEnd);
		let buf = "";
		proc.stdout?.on("data", (d: Buffer | string) => {
			buf += d.toString();
			let i: number;
			while ((i = buf.indexOf("\n")) >= 0) {
				const line = buf.slice(0, i).trim();
				buf = buf.slice(i + 1);
				if (!line) continue;
				try {
					this.onLine(JSON.parse(line));
				} catch {
					// ignore malformed lines
				}
			}
		});
	}

	private lost(): void {
		this.opts.store.online = false;
		if (this.stopped || this.reconnectTimer) return;
		this.reconnectTimer = setTimeout(() => {
			this.reconnectTimer = undefined;
			this.connect();
		}, this.delay);
		this.delay = Math.min(this.delay * 2, this.opts.backoffMs.max);
	}

	private onLine(msg: any): void {
		if (Array.isArray(msg.terminals)) {
			this.terminals = new Map(msg.terminals.map((t: CoreTerminal) => [t.address, t]));
			this.delay = this.opts.backoffMs.min;
			this.publish();
			this.opts.store.online = true;
			return;
		}
		const ev = msg.params;
		if (msg.method !== "event" || !ev?.type || !ev.terminal) return;
		const prev = this.terminals.get(ev.terminal);
		const data = ev.data ?? {};
		switch (ev.type) {
			case "created":
				this.terminals.set(ev.terminal, { ...data, address: ev.terminal });
				break;
			case "removed":
				this.terminals.delete(ev.terminal);
				break;
			case "finished":
				if (prev) this.terminals.set(ev.terminal, { ...prev, state: "finished" });
				break;
			case "status":
				if (prev) this.terminals.set(ev.terminal, { ...prev, status: data.status ?? null, status_ms: Date.now() });
				break;
			case "labels":
				if (prev) this.terminals.set(ev.terminal, { ...prev, labels: data.labels ?? {} });
				break;
			default:
				return;
		}
		this.publish();
	}

	private publish(): void {
		this.opts.store.applySnapshot(toSnapshot([...this.terminals.values()], this.opts.store.focusedPaneId()));
	}

	/**
	 * Focus changes mark a done agent seen; `force` applies focus even when it hasn't changed.
	 * Reads can overlap and finish out of order, so a result from a read that started
	 * before the last applied one is dropped rather than moving focus back.
	 */
	private async pollFocus(force: boolean): Promise<void> {
		const readId = ++this.readsStarted;
		let active: string | null;
		try {
			active = activeTerminal(await this.opts.readLayout());
		} catch {
			active = null;
		}
		if (this.stopped && !force) return;
		// Even a forced read is dropped if a newer one already landed: that newer focus is what the caller wants.
		if (readId < this.lastAppliedRead) return;
		this.lastAppliedRead = readId;
		if (force || active !== this.lastActive) {
			this.lastActive = active;
			this.opts.store.applyFocus(active);
		}
	}
}
