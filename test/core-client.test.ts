import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isWaiting } from "../src/core/attention";
import { AgentStore } from "../src/core/store";
import { type EventsProcess, HerdrCoreClient } from "../src/herdrcore/client";
import type { AppLayout, CoreTerminal } from "../src/herdrcore/model";

class FakeProc extends EventEmitter implements EventsProcess {
	stdout = new PassThrough();
	killed = false;
	kill(): boolean {
		this.killed = true;
		return true;
	}
	line(obj: object): void {
		this.stdout.write(JSON.stringify(obj) + "\n");
	}
	event(type: string, terminal: string, data: object): void {
		this.line({ jsonrpc: "2.0", method: "event", params: { type, terminal, data, seq: 1 } });
	}
}

function term(address: string, state = "idle", where = `space / ${address}`): CoreTerminal {
	return { address, state: "live", name: null, cwd: "/x", labels: { where }, status: { app: "claude-code", state }, status_ms: 1 };
}

/** A layout where Herdr.app is showing `terminal`. */
function showing(terminal: string): AppLayout {
	return { spaces: [{ active: true, tabs: [{ active: true, terminals: [{ terminal, app: "claude-code" }] }] }] };
}

let client: HerdrCoreClient | undefined;
afterEach(() => client?.stop());

function setup(layout: () => Promise<AppLayout> = async () => ({ spaces: [] })) {
	const store = new AgentStore();
	const procs: FakeProc[] = [];
	client = new HerdrCoreClient({
		store,
		spawnEvents: () => {
			const p = new FakeProc();
			procs.push(p);
			return p;
		},
		readLayout: layout,
		backoffMs: { min: 10, max: 40 },
		focusPollMs: 20,
	});
	client.start();
	return { store, procs };
}

describe("HerdrCoreClient", () => {
	it("seeds the store from the first snapshot line and goes online", async () => {
		const { store, procs } = setup();
		procs[0].line({ channel: null, seq: 1, terminals: [term("t4", "blocked")] });
		await vi.waitFor(() => expect(store.byPane("t4")?.status).toBe("blocked"));
		expect(store.online).toBe(true);
		expect(store.byPane("t4")?.label).toBe("t4");
	});

	it("applies status, created and removed events", async () => {
		const { store, procs } = setup();
		procs[0].line({ terminals: [term("t4")] });
		procs[0].event("status", "t4", { status: { app: "claude-code", state: "done" }, reported: true });
		await vi.waitFor(() => expect(store.byPane("t4")?.status).toBe("done"));
		procs[0].event("created", "t5", term("t5", "working"));
		await vi.waitFor(() => expect(store.byPane("t5")?.status).toBe("working"));
		procs[0].event("removed", "t4", {});
		await vi.waitFor(() => expect(store.byPane("t4")).toBeUndefined());
	});

	it("carries the kind of a blocked status into the store", async () => {
		const { store, procs } = setup();
		procs[0].line({ terminals: [term("t4")] });
		procs[0].event("status", "t4", { status: { app: "claude-code", state: "blocked", kind: "question", msg: "input needed" }, reported: true });
		await vi.waitFor(() => expect(store.byPane("t4")?.blockedKind).toBe("question"));
		procs[0].event("status", "t4", { status: { app: "claude-code", state: "working" }, reported: true });
		await vi.waitFor(() => expect(store.byPane("t4")?.status).toBe("working"));
		expect(store.byPane("t4")?.blockedKind).toBeNull();
	});

	it("drops a terminal once it finishes", async () => {
		const { store, procs } = setup();
		procs[0].line({ terminals: [term("t4")] });
		await vi.waitFor(() => expect(store.agents()).toHaveLength(1));
		procs[0].event("finished", "t4", { exit_code: 0 });
		await vi.waitFor(() => expect(store.agents()).toHaveLength(0));
	});

	it("updates the label when labels change", async () => {
		const { store, procs } = setup();
		procs[0].line({ terminals: [term("t4")] });
		procs[0].event("labels", "t4", { labels: { where: "deck / renamed" } });
		await vi.waitFor(() => expect(store.byPane("t4")?.label).toBe("renamed"));
	});

	it("goes offline when the events process exits and reconnects with a fresh snapshot", async () => {
		const { store, procs } = setup();
		procs[0].line({ terminals: [term("t4")] });
		await vi.waitFor(() => expect(store.online).toBe(true));
		procs[0].emit("exit", 1);
		expect(store.online).toBe(false);
		await vi.waitFor(() => expect(procs).toHaveLength(2));
		procs[1].line({ terminals: [term("t4"), term("t5")] });
		await vi.waitFor(() => expect(store.online).toBe(true));
		expect(store.agents()).toHaveLength(2);
	});

	it("tracks the terminal Herdr.app is showing and marks a done agent seen when you switch to it", async () => {
		let active = "t1";
		const layout = async () => showing(active);
		const { store, procs } = setup(layout);
		procs[0].line({ terminals: [term("t1"), term("t4", "done")] });
		await vi.waitFor(() => expect(store.focusedPaneId()).toBe("t1"));
		expect(isWaiting(store.byPane("t4")!)).toBe(true);
		active = "t4";
		await vi.waitFor(() => expect(isWaiting(store.byPane("t4")!)).toBe(false));
	});

	it("refresh() reads the active terminal right away", async () => {
		let active = "t1";
		const layout = async () => showing(active);
		const store = new AgentStore();
		client = new HerdrCoreClient({ store, spawnEvents: () => new FakeProc(), readLayout: layout, focusPollMs: 60_000 });
		client.start();
		active = "t7";
		await client.refresh();
		expect(store.focusedPaneId()).toBe("t7");
	});

	it("ignores a slow, older layout read that resolves after a newer one", async () => {
		const reads: ((layout: AppLayout) => void)[] = [];
		const store = new AgentStore();
		const proc = new FakeProc();
		client = new HerdrCoreClient({
			store,
			spawnEvents: () => proc,
			readLayout: () => new Promise((resolve) => reads.push(resolve)),
			focusPollMs: 60_000,
		});
		client.start(); // periodic read #0 starts and hangs
		proc.line({ terminals: [term("t1"), term("t4", "done")] });
		await vi.waitFor(() => expect(store.byPane("t4")).toBeDefined());

		const refreshed = client.refresh(); // forced read #1 starts later
		reads[1](showing("t1"));
		await refreshed;
		expect(store.focusedPaneId()).toBe("t1");

		reads[0](showing("t4")); // the stale read lands last
		await new Promise((r) => setTimeout(r, 0));
		expect(store.focusedPaneId()).toBe("t1");
		expect(isWaiting(store.byPane("t4")!)).toBe(true);
	});

	it("treats an unreadable layout (app closed) as no focus", async () => {
		const { store, procs } = setup(async () => {
			throw new Error("Herdr is not open");
		});
		procs[0].line({ terminals: [term("t1")] });
		await client!.refresh();
		expect(store.focusedPaneId()).toBeNull();
	});
});
