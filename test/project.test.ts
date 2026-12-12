import { describe, expect, it, vi } from "vitest";
import { ProjectResolver } from "../src/core/project";
import { AgentStore, type SnapshotInput } from "../src/core/store";
import { ProjectWatcher } from "../src/signals/projects";

type A = SnapshotInput["agents"][number];
function a(p: Partial<A> & { terminal_id: string }): A {
	return { pane_id: `w1:${p.terminal_id}`, agent: "claude", name: null, agent_status: "idle", state_change_seq: 1, cwd: "/x/proj", tab_id: "w1:t1", workspace_id: "w1", plan: null, ...p };
}
function snap(agents: A[], focused: string | null = null): SnapshotInput {
	return { agents, tabs: [], workspaces: [], focused_pane_id: focused };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("ProjectResolver", () => {
	it("looks up each cwd once across repeated and concurrent calls", async () => {
		const gitRoot = vi.fn(async (cwd: string) => (cwd === "/x/proj/src" ? "/x/proj" : null));
		const r = new ProjectResolver(gitRoot);
		const [p1, p2] = await Promise.all([r.resolve("/x/proj/src"), r.resolve("/x/proj/src")]);
		expect(p1).toBe("/x/proj");
		expect(p2).toBe("/x/proj");
		expect(await r.resolve("/x/proj/src")).toBe("/x/proj");
		expect(gitRoot).toHaveBeenCalledTimes(1);
	});

	it("caches null", async () => {
		const gitRoot = vi.fn(async () => null);
		const r = new ProjectResolver(gitRoot);
		expect(await r.resolve("/tmp")).toBeNull();
		expect(await r.resolve("/tmp")).toBeNull();
		expect(gitRoot).toHaveBeenCalledTimes(1);
	});

	it("caches a rejected lookup as null", async () => {
		const gitRoot = vi.fn(async (): Promise<string | null> => {
			throw new Error("git failed");
		});
		const r = new ProjectResolver(gitRoot);
		expect(await r.resolve("/x")).toBeNull();
		expect(await r.resolve("/x")).toBeNull();
		expect(gitRoot).toHaveBeenCalledTimes(1);
	});
});

describe("ProjectWatcher", () => {
	it("resolves each new cwd once and applies it", async () => {
		const store = new AgentStore();
		const gitRoot = vi.fn(async (cwd: string) => (cwd.startsWith("/x/proj") ? "/x/proj" : null));
		const w = new ProjectWatcher(store, new ProjectResolver(gitRoot));
		store.applySnapshot(snap([a({ terminal_id: "T1" }), a({ terminal_id: "T2" })]));
		w.start();
		await flush();
		expect(store.byTerminalId("T1")!.project).toBe("/x/proj");
		expect(store.byTerminalId("T2")!.project).toBe("/x/proj");
		store.applySnapshot(snap([a({ terminal_id: "T1" }), a({ terminal_id: "T2" }), a({ terminal_id: "T3", cwd: "/x/proj/src" })]));
		await flush();
		expect(store.byTerminalId("T3")!.project).toBe("/x/proj");
		store.applySnapshot(snap([a({ terminal_id: "T1", agent_status: "working" }), a({ terminal_id: "T3", cwd: "/x/proj/src" })]));
		await flush();
		expect(gitRoot.mock.calls.map((c) => c[0])).toEqual(["/x/proj", "/x/proj/src"]);
		w.stop();
	});

	it("skips an agent with a null cwd", async () => {
		const store = new AgentStore();
		const gitRoot = vi.fn(async () => "/x/proj");
		const w = new ProjectWatcher(store, new ProjectResolver(gitRoot));
		w.start();
		store.applySnapshot(snap([a({ terminal_id: "T1", cwd: null })]));
		await flush();
		expect(gitRoot).not.toHaveBeenCalled();
		expect(store.byTerminalId("T1")!.project).toBeNull();
		w.stop();
	});

	it("stops watching after stop", async () => {
		const store = new AgentStore();
		const gitRoot = vi.fn(async () => "/x/proj");
		const w = new ProjectWatcher(store, new ProjectResolver(gitRoot));
		w.start();
		w.stop();
		store.applySnapshot(snap([a({ terminal_id: "T1" })]));
		await flush();
		expect(gitRoot).not.toHaveBeenCalled();
	});
});
