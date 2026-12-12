import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentStore, type SnapshotInput } from "../src/core/store";
import type { AgentStatus } from "../src/core/types";
import { SignalReader, type SignalReaderDeps } from "../src/signals/reader";
import { contextWindowFor } from "../src/signals/windows";

const MODEL = "claude-opus-5-5";
const W = contextWindowFor(MODEL)!;

function turn(tokens: number): string {
	return `${JSON.stringify({ type: "assistant", isSidechain: false, message: { model: MODEL, usage: { input_tokens: tokens, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 } } })}\n`;
}
const pct = (p: number) => (W * p) / 100;

function storeWith(agents: Array<{ id: string; kind?: string; status?: AgentStatus }>): AgentStore {
	const s = new AgentStore();
	const snap: SnapshotInput = {
		agents: agents.map((a, i) => ({ pane_id: `w1:p${i}`, terminal_id: a.id, agent: a.kind ?? "claude", name: null, agent_status: a.status ?? "idle", state_change_seq: 1, cwd: "/x/proj", tab_id: "w1:t1", workspace_id: "w1", plan: null })),
		tabs: [{ tab_id: "w1:t1", label: "1" }],
		workspaces: [{ workspace_id: "w1", label: "~" }],
		focused_pane_id: null,
	};
	s.applySnapshot(snap);
	return s;
}

/** In-memory files: transcripts by path, sessions by pid, pid by terminal. */
function fakes(store: AgentStore) {
	const files = new Map<string, string>();
	const sessions = new Map<number, string>();
	const pids = new Map<string, number | null>();
	const deps = {
		store,
		foregroundPid: vi.fn(async (t: string) => pids.get(t) ?? null),
		readSession: vi.fn(async (pid: number) => {
			const s = sessions.get(pid);
			if (s === undefined) throw new Error("ENOENT");
			return s;
		}),
		findTranscript: vi.fn(async (id: string) => (files.has(`/p/${id}.jsonl`) ? `/p/${id}.jsonl` : null)),
		readFrom: vi.fn(async (path: string, from: number) => {
			const buf = Buffer.from(files.get(path) ?? "", "utf8");
			const start = from < 0 ? Math.max(0, buf.length - 262144) : from;
			return { text: buf.subarray(start).toString("utf8"), size: buf.length };
		}),
	} satisfies SignalReaderDeps;
	const link = (terminal: string, pid: number, sessionId: string) => {
		pids.set(terminal, pid);
		sessions.set(pid, JSON.stringify({ pid, sessionId }));
		if (!files.has(`/p/${sessionId}.jsonl`)) files.set(`/p/${sessionId}.jsonl`, "");
	};
	const append = (sessionId: string, text: string) => files.set(`/p/${sessionId}.jsonl`, (files.get(`/p/${sessionId}.jsonl`) ?? "") + text);
	return { deps, files, sessions, pids, link, append };
}

const ctx = (s: AgentStore, id: string) => s.byTerminalId(id)?.context;

describe("SignalReader.refresh", () => {
	it("puts the transcript's context use in the store", async () => {
		const store = storeWith([{ id: "T1" }]);
		const f = fakes(store);
		f.link("T1", 100, "s1");
		f.append("s1", '{"type":"user"}\n' + turn(pct(10)) + turn(pct(40)));
		await new SignalReader(f.deps).refresh("T1");
		expect(ctx(store, "T1")).toBe(40);
	});

	it("reads only what was appended since the last read", async () => {
		const store = storeWith([{ id: "T1" }]);
		const f = fakes(store);
		f.link("T1", 100, "s1");
		f.append("s1", '{"type":"user"}\n' + turn(pct(10)));
		const r = new SignalReader(f.deps);
		await r.refresh("T1");
		const size = Buffer.byteLength(f.files.get("/p/s1.jsonl")!);
		f.append("s1", turn(pct(20)));
		await r.refresh("T1");
		expect(f.deps.readFrom).toHaveBeenLastCalledWith("/p/s1.jsonl", size);
		expect(ctx(store, "T1")).toBe(20);
	});

	it("drops the first, possibly partial, line of a first read from the tail of a large file", async () => {
		const store = storeWith([{ id: "T1" }]);
		const f = fakes(store);
		f.link("T1", 100, "s1");
		// The read window starts right at the "{" of a 30% turn glued to junk, so that cut line parses if kept.
		const head = "junk";
		const cutLine = turn(pct(30));
		const padOpen = '{"type":"user","pad":"';
		const padClose = '"}\n';
		const padLen = 262144 - Buffer.byteLength(cutLine) - padOpen.length - padClose.length;
		f.files.set("/p/s1.jsonl", head + cutLine + padOpen + "y".repeat(padLen) + padClose);
		await new SignalReader(f.deps).refresh("T1");
		expect(f.deps.readFrom).toHaveBeenCalledWith("/p/s1.jsonl", -1);
		expect((await f.deps.readFrom.mock.results[0].value).text.startsWith(cutLine)).toBe(true);
		expect(ctx(store, "T1")).toBeNull();
	});

	it("uses an appended half line only once its remainder arrives", async () => {
		const store = storeWith([{ id: "T1" }]);
		const f = fakes(store);
		f.link("T1", 100, "s1");
		f.append("s1", '{"type":"user"}\n' + turn(pct(10)));
		const r = new SignalReader(f.deps);
		await r.refresh("T1");
		const line = turn(pct(60));
		const cut = 30;
		f.append("s1", line.slice(0, cut));
		await r.refresh("T1");
		expect(ctx(store, "T1")).toBe(10);
		f.append("s1", line.slice(cut));
		await r.refresh("T1");
		expect(ctx(store, "T1")).toBe(60);
	});

	it("follows the pid to a new session and its transcript", async () => {
		const store = storeWith([{ id: "T1" }]);
		const f = fakes(store);
		f.link("T1", 100, "s1");
		f.append("s1", '{"type":"user"}\n' + turn(pct(70)));
		const r = new SignalReader(f.deps);
		await r.refresh("T1");
		expect(ctx(store, "T1")).toBe(70);
		f.link("T1", 100, "s2");
		f.append("s2", '{"type":"user"}\n' + turn(pct(5)));
		await r.refresh("T1");
		expect(f.deps.readFrom).toHaveBeenLastCalledWith("/p/s2.jsonl", -1);
		expect(ctx(store, "T1")).toBe(5);
	});

	it("starts over when the file shrinks below the stored offset", async () => {
		const store = storeWith([{ id: "T1" }]);
		const f = fakes(store);
		f.link("T1", 100, "s1");
		f.append("s1", '{"type":"user"}\n' + turn(pct(10)) + turn(pct(20)));
		const r = new SignalReader(f.deps);
		await r.refresh("T1");
		f.files.set("/p/s1.jsonl", '{"type":"user"}\n' + turn(pct(15)));
		await r.refresh("T1");
		expect(f.deps.readFrom).toHaveBeenLastCalledWith("/p/s1.jsonl", -1);
		expect(ctx(store, "T1")).toBe(15);
	});

	describe("applies null when a link is missing", () => {
		async function primed() {
			const store = storeWith([{ id: "T1" }]);
			const f = fakes(store);
			f.link("T1", 100, "s1");
			f.append("s1", '{"type":"user"}\n' + turn(pct(50)));
			const r = new SignalReader(f.deps);
			await r.refresh("T1");
			expect(ctx(store, "T1")).toBe(50);
			return { store, f, r };
		}
		it("no foreground pid", async () => {
			const { store, f, r } = await primed();
			// The process exited: Herdr reports none, and its session file went with it.
			f.pids.set("T1", null);
			f.sessions.delete(100);
			await r.refresh("T1");
			expect(f.deps.foregroundPid).toHaveBeenCalledTimes(2);
			expect(ctx(store, "T1")).toBeNull();
		});
		it("session file missing", async () => {
			const { store, f, r } = await primed();
			f.sessions.delete(100);
			await r.refresh("T1");
			expect(ctx(store, "T1")).toBeNull();
		});
		it("session file belongs to another pid", async () => {
			const { store, f, r } = await primed();
			f.sessions.set(100, JSON.stringify({ pid: 101, sessionId: "s1" }));
			await r.refresh("T1");
			expect(ctx(store, "T1")).toBeNull();
		});
		it("no transcript", async () => {
			const { store, f, r } = await primed();
			f.files.delete("/p/s1.jsonl");
			await r.refresh("T1");
			expect(ctx(store, "T1")).toBeNull();
		});
		it("reading the transcript fails", async () => {
			const { store, f, r } = await primed();
			f.deps.readFrom.mockRejectedValueOnce(new Error("EIO"));
			await r.refresh("T1");
			expect(ctx(store, "T1")).toBeNull();
		});
	});

	it("never reads an agent that is not Claude", async () => {
		const store = storeWith([{ id: "T2", kind: "codex" }]);
		const f = fakes(store);
		await new SignalReader(f.deps).refresh("T2");
		expect(f.deps.foregroundPid).not.toHaveBeenCalled();
		expect(f.deps.readFrom).not.toHaveBeenCalled();
	});
});

describe("SignalReader.start", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("refreshes on a status change, polls a working agent every 5000 ms, never an idle one, and stops", async () => {
		vi.useFakeTimers();
		const store = storeWith([{ id: "T1", status: "working" }, { id: "T2", status: "idle" }, { id: "T3", kind: "codex", status: "working" }]);
		const f = fakes(store);
		const r = new SignalReader(f.deps);
		const refresh = vi.spyOn(r, "refresh");
		r.start();
		await vi.advanceTimersByTimeAsync(0);
		// first sight counts as a status change
		expect(refresh.mock.calls.map((c) => c[0]).sort()).toEqual(["T1", "T2"]);
		refresh.mockClear();

		await vi.advanceTimersByTimeAsync(4999);
		expect(refresh).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(refresh.mock.calls.map((c) => c[0])).toEqual(["T1"]);
		await vi.advanceTimersByTimeAsync(5000);
		expect(refresh.mock.calls.map((c) => c[0])).toEqual(["T1", "T1"]);
		refresh.mockClear();

		store.applyStatus("w1:p1", "working");
		await vi.advanceTimersByTimeAsync(0);
		expect(refresh.mock.calls.map((c) => c[0])).toEqual(["T2"]);
		refresh.mockClear();

		r.stop();
		store.applyStatus("w1:p1", "done");
		await vi.advanceTimersByTimeAsync(20000);
		expect(refresh).not.toHaveBeenCalled();
	});
});

describe("SignalReader asks for an agent's process only when it may have changed", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it("three timer polls of a working agent ask for its pid once", async () => {
		vi.useFakeTimers();
		const store = storeWith([{ id: "T1", status: "working" }]);
		const f = fakes(store);
		f.link("T1", 100, "s1");
		f.append("s1", '{"type":"user"}\n' + turn(pct(10)));
		const r = new SignalReader(f.deps);
		r.start();
		await vi.advanceTimersByTimeAsync(0);
		f.append("s1", turn(pct(30)));
		await vi.advanceTimersByTimeAsync(15000);
		expect(f.deps.readFrom.mock.calls.length).toBeGreaterThanOrEqual(4);
		expect(f.deps.foregroundPid).toHaveBeenCalledTimes(1);
		expect(ctx(store, "T1")).toBe(30);
		r.stop();
	});

	it("a status change asks again", async () => {
		const store = storeWith([{ id: "T1", status: "working" }]);
		const f = fakes(store);
		f.link("T1", 100, "s1");
		f.append("s1", '{"type":"user"}\n' + turn(pct(10)));
		const r = new SignalReader(f.deps);
		await r.refresh("T1");
		await r.refresh("T1");
		expect(f.deps.foregroundPid).toHaveBeenCalledTimes(1);
		store.applyStatus("w1:p0", "idle");
		await r.refresh("T1");
		expect(f.deps.foregroundPid).toHaveBeenCalledTimes(2);
	});

	it("a missing session file for the cached pid asks once more and uses the new pid", async () => {
		const store = storeWith([{ id: "T1", status: "working" }]);
		const f = fakes(store);
		f.link("T1", 100, "s1");
		f.append("s1", '{"type":"user"}\n' + turn(pct(10)));
		const r = new SignalReader(f.deps);
		await r.refresh("T1");
		f.sessions.delete(100);
		f.link("T1", 200, "s2");
		f.append("s2", '{"type":"user"}\n' + turn(pct(55)));
		await r.refresh("T1");
		expect(f.deps.foregroundPid).toHaveBeenCalledTimes(2);
		expect(f.deps.readSession).toHaveBeenLastCalledWith(200);
		expect(ctx(store, "T1")).toBe(55);
	});

	it("forgets the pid of an agent that left the store", async () => {
		const store = storeWith([{ id: "T1", status: "working" }]);
		const f = fakes(store);
		f.link("T1", 100, "s1");
		f.append("s1", '{"type":"user"}\n' + turn(pct(10)));
		const r = new SignalReader(f.deps);
		r.start();
		await vi.waitFor(() => expect(ctx(store, "T1")).toBe(10));
		store.applySnapshot({ agents: [], tabs: [], workspaces: [], focused_pane_id: null });
		store.applySnapshot({ agents: [{ pane_id: "w1:p0", terminal_id: "T1", agent: "claude", name: null, agent_status: "working", state_change_seq: 1, cwd: "/x/proj", tab_id: "w1:t1", workspace_id: "w1", plan: null }], tabs: [], workspaces: [], focused_pane_id: null });
		await vi.waitFor(() => expect(f.deps.foregroundPid).toHaveBeenCalledTimes(2));
		r.stop();
	});
});
