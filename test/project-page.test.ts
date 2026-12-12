import { describe, expect, it, vi } from "vitest";
import { MORE, slotFace, tileFace } from "../src/core/faces";
import { projectPlan } from "../src/core/project-plan";
import { AgentStore, type SnapshotInput } from "../src/core/store";
import type { AgentView } from "../src/core/types";
import { overflowPage, queuePage, projectPage, type ProjectPageDeps } from "../src/pages/project";

function view(p: Partial<AgentView>): AgentView {
	return { terminalId: "T", paneId: "w1:p", kind: "claude", status: "idle", label: "api", enteredAt: 0, seen: false, plan: null, context: null, advisory: false, cwd: "/x/a", project: "/x/a", since: null, focused: false, blockedKind: null, ...p };
}

type A = SnapshotInput["agents"][number];
function a(p: Partial<A> & { terminal_id: string }): A {
	return { pane_id: `w1:${p.terminal_id}`, agent: "claude", name: p.terminal_id, agent_status: "idle", state_change_seq: 1, cwd: "/x/a", tab_id: "w1:t1", workspace_id: "w1", plan: null, ...p };
}

function storeWith(agents: A[]): AgentStore {
	const s = new AgentStore();
	s.applySnapshot({ agents, tabs: [], workspaces: [], focused_pane_id: null });
	s.applyProject("/x/a", "/x/a");
	s.applyProject("/x/b", "/x/b");
	s.online = true;
	return s;
}

function deps(store: AgentStore, focus: ProjectPageDeps["focus"] = vi.fn(async () => {})): ProjectPageDeps {
	return { store, focus };
}

describe("projectPlan", () => {
	it("is the whole percent of steps done across the project's agents with a plan", () => {
		const agents = [
			view({ plan: { done: 2, total: 5 } }),
			view({ plan: { done: 1, total: 5 } }),
			view({ project: "/x/b", plan: { done: 9, total: 9 } }),
			view({ plan: null }),
		];
		expect(projectPlan(agents, "/x/a")).toBe(30);
	});

	it("is null when no agent in the project has a plan", () => {
		expect(projectPlan([view({}), view({ project: "/x/b", plan: { done: 1, total: 2 } })], "/x/a")).toBeNull();
	});

	it("is null with no project", () => {
		expect(projectPlan([view({ project: null, plan: { done: 1, total: 2 } })], null)).toBeNull();
	});
});

describe("projectPage", () => {
	it("lists only that project's agents in attention order", () => {
		const store = storeWith([
			a({ terminal_id: "idle" }),
			a({ terminal_id: "blocked", agent_status: "blocked" }),
			a({ terminal_id: "other", cwd: "/x/b", agent_status: "blocked" }),
			a({ terminal_id: "working", agent_status: "working" }),
		]);
		const slots = projectPage("/x/a", deps(store)).slots();
		expect(slots).toHaveLength(9);
		const byTerminal = (id: string) => slotFace(store.byTerminalId(id), 0, true);
		expect(slots.slice(0, 3).map((s) => s?.face)).toEqual([byTerminal("blocked"), byTerminal("working"), byTerminal("idle")]);
		expect(slots.slice(3).every((s) => s === null)).toBe(true);
	});

	it("a press focuses the drawn agent, marks it seen and closes", async () => {
		const store = storeWith([a({ terminal_id: "T1", agent_status: "done" })]);
		const focus = vi.fn(async () => {});
		const slot = projectPage("/x/a", deps(store, focus)).slots()[0]!;
		expect(await slot.press!()).toBe("close");
		expect(focus).toHaveBeenCalledWith("w1:T1");
		expect(store.byTerminalId("T1")!.seen).toBe(true);
	});

	it("a failed focus alerts", async () => {
		const store = storeWith([a({ terminal_id: "T1", agent_status: "done" })]);
		const focus = vi.fn(async () => {
			throw new Error("app closed");
		});
		const slot = projectPage("/x/a", deps(store, focus)).slots()[0]!;
		expect(await slot.press!()).toBe("alert");
		expect(store.byTerminalId("T1")!.seen).toBe(false);
	});

	it("ten agents page with a more slot", async () => {
		const store = storeWith(Array.from({ length: 10 }, (_, i) => a({ terminal_id: `T${i}` })));
		const page = projectPage("/x/a", deps(store));
		const first = page.slots();
		expect(first[8]!.face).toBe(MORE);
		expect(first.slice(0, 8).every((s) => s !== null && s.face !== MORE)).toBe(true);
		expect(await first[8]!.press!()).toBe("stay");
		const second = page.slots();
		expect(second.slice(0, 2).every((s) => s !== null && s.face !== MORE)).toBe(true);
		expect(second[8]!.face).toBe(MORE);
	});

	it("draws the Plan bottom key with the project's plan and no press", () => {
		const store = storeWith([a({ terminal_id: "T1", plan: { done: 1, total: 4 } }), a({ terminal_id: "T2", cwd: "/x/b", plan: { done: 1, total: 1 } })]);
		const plan = projectPage("/x/a", deps(store)).bottom!().plan!;
		expect(plan.face).toBe(tileFace("plan", "25%", true));
		expect(plan.press).toBeUndefined();
	});

	it("draws an empty Plan tile when the project has no plan", () => {
		const store = storeWith([a({ terminal_id: "T1" })]);
		expect(projectPage("/x/a", deps(store)).bottom!().plan!.face).toBe(tileFace("plan", null, true));
	});
});

describe("board lists", () => {
	it("opens overflow on agent nine and wraps to the first eight", async () => {
		const store = storeWith(Array.from({ length: 14 }, (_, i) => a({ terminal_id: String(i + 1).padStart(2, "0") })));
		const d = deps(store);
		const page = overflowPage(d);
		const slots = page.slots();
		expect(slots[0]?.face).toContain(">09<");
		expect(slots[5]?.face).toContain(">14<");
		expect(slots[8]?.face).toBe(MORE);
		await slots[8]?.press?.();
		expect(page.slots()[0]?.face).toContain(">01<");
	});

	it("separates waiting and working agents across repositories", async () => {
		const store = storeWith([
			a({ terminal_id: "build", agent_status: "working" }),
			a({ terminal_id: "api", agent_status: "blocked", cwd: "/x/b" }),
			a({ terminal_id: "test", agent_status: "done" }),
		]);
		const d = deps(store);
		const waiting = queuePage("waiting", d);
		expect(waiting.bottom?.().waiting?.face).toContain(">2<");
		expect(waiting.slots()[0]?.face).toContain(">api<");
		expect(waiting.slots()[1]?.face).toContain(">test<");
		const working = queuePage("working", d);
		expect(working.slots()[0]?.face).toContain(">build<");
		expect(working.slots()[1]).toBeNull();
		await working.slots()[0]?.press?.();
		expect(d.focus).toHaveBeenCalledWith("w1:build");
	});
});
