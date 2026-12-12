import { describe, expect, it, vi } from "vitest";
import { type KeyResult, SWARM_PLAN_TASK, bottomFace, openFlowMenu, pressBottom, pressTile, showResult, startSwarmTriage, swarmSpaceName, tileBoardFace, tileKind } from "../src/actions/bottom-key";
import { BLANK, faceState } from "../src/core/faces";
import { DEFAULT_FLOW_COMMANDS, SentLog } from "../src/core/flow-commands";
import { type Page, PageController, type PressResult } from "../src/core/pages";
import { AgentStore, type SnapshotInput } from "../src/core/store";

type A = SnapshotInput["agents"][number];
function a(p: Partial<A> & { terminal_id: string }): A {
	return { pane_id: `w1:${p.terminal_id}`, agent: "claude", name: p.terminal_id, agent_status: "idle", state_change_seq: 1, cwd: "/x/a", tab_id: "w1:t1", workspace_id: "w1", plan: null, ...p };
}

function storeWith(agents: A[], focused: string | null = null): AgentStore {
	const s = new AgentStore();
	s.applySnapshot({ agents, tabs: [], workspaces: [], focused_pane_id: focused });
	s.applyProject("/x/a", "/x/a");
	s.online = true;
	return s;
}

/** A page that draws only the Flow bottom key; each draw gives it a new face. */
function fakePage(press: () => Promise<PressResult>): Page & { draws: number } {
	const page = {
		id: "fake",
		draws: 0,
		slots: () => [],
		bottom: () => ({ flow: { face: `flow-${++page.draws}`, press } }),
	};
	return page;
}

describe("bottomFace", () => {
	it("is the board face with no page open", () => {
		expect(bottomFace(new PageController(), "flow", () => "board")).toBe("board");
	});

	it("is the page's key, as last drawn, while a page is open", () => {
		const pages = new PageController();
		const page = fakePage(async () => "stay");
		pages.open(page);
		pages.render();
		expect(bottomFace(pages, "flow", () => "board")).toBe("flow-1");
		// Drawing a bottom key does not draw the page again, so slots keep acting on what they show.
		expect(page.draws).toBe(1);
	});

	it("is blank for a key the open page does not draw", () => {
		const pages = new PageController();
		pages.open(fakePage(async () => "stay"));
		pages.render();
		expect(bottomFace(pages, "plan", () => "board")).toBe(BLANK);
	});
});

describe("pressBottom", () => {
	it("runs the page's handler while a page is open, not the key's own action", async () => {
		const pages = new PageController();
		const press = vi.fn(async (): Promise<PressResult> => "ok");
		pages.open(fakePage(press));
		pages.render();
		const own = vi.fn(async (): Promise<KeyResult> => "alert");
		expect(await pressBottom(pages, "flow", own)).toBe("ok");
		expect(press).toHaveBeenCalledOnce();
		expect(own).not.toHaveBeenCalled();
		expect(pages.current()).toBeNull();
	});

	it("does nothing for a key the open page does not draw", async () => {
		const pages = new PageController();
		pages.open(fakePage(async () => "ok"));
		pages.render();
		const own = vi.fn(async (): Promise<KeyResult> => "alert");
		expect(await pressBottom(pages, "swarm", own)).toBe("none");
		expect(own).not.toHaveBeenCalled();
	});

	it("runs the key's own action with no page open", async () => {
		const own = vi.fn(async (): Promise<KeyResult> => "alert");
		expect(await pressBottom(new PageController(), "swarm", own)).toBe("alert");
		expect(own).toHaveBeenCalledOnce();
	});
});

describe("showResult", () => {
	const key = () => ({ showOk: vi.fn(async () => {}), showAlert: vi.fn(async () => {}) });

	it("flashes OK for ok and the alert for alert", async () => {
		const ok = key();
		await showResult("ok", ok);
		expect(ok.showOk).toHaveBeenCalledOnce();
		expect(ok.showAlert).not.toHaveBeenCalled();
		const alert = key();
		await showResult("alert", alert);
		expect(alert.showAlert).toHaveBeenCalledOnce();
		expect(alert.showOk).not.toHaveBeenCalled();
	});

	for (const result of ["close", "stay", "none"] as const) {
		it(`shows nothing for ${result}`, async () => {
			const k = key();
			await showResult(result, k);
			expect(k.showOk).not.toHaveBeenCalled();
			expect(k.showAlert).not.toHaveBeenCalled();
		});
	}
});

describe("openFlowMenu", () => {
	function setup(store: AgentStore, refresh = vi.fn(async () => {})) {
		const pages = new PageController();
		const send = vi.fn(async () => {});
		return { pages, send, refresh, deps: { store, pages, refresh, menu: { store, sent: new SentLog(), send } } };
	}

	it("re-reads focus, then opens the menu on the commands step for the focused idle Claude agent", async () => {
		const store = storeWith([a({ terminal_id: "T1" }), a({ terminal_id: "T2" })]);
		const { pages, refresh, deps } = setup(store, vi.fn(async () => store.applyFocus("w1:T2")));
		expect(await openFlowMenu(deps, DEFAULT_FLOW_COMMANDS)).toBe("none");
		expect(refresh).toHaveBeenCalledOnce();
		expect(pages.current()?.id).toBe("flow-menu");
		// Preselected: the commands show and the Flow key names the agent.
		const drawn = pages.render();
		expect(faceState(drawn.slots[0]!.face)).toMatch(/^command/);
		expect(drawn.bottom.flow?.face).toContain("T2");
	});

	it("opens on the select step when the focused pane is not an agent", async () => {
		const store = storeWith([a({ terminal_id: "T1" })], "w1:shell");
		const { pages, deps } = setup(store);
		await openFlowMenu(deps, DEFAULT_FLOW_COMMANDS);
		expect(faceState(pages.render().bottom.flow!.face)).toBe("summary-info");
	});

	it("uses the commands it is given", async () => {
		const store = storeWith([a({ terminal_id: "T1" })], "w1:T1");
		const { pages, deps } = setup(store);
		await openFlowMenu(deps, [{ label: "ship", command: "/ship" }]);
		expect(pages.render().slots[0]?.face).toContain(">ship<");
	});

	it("alerts when no agent can take a command", async () => {
		const store = storeWith([a({ terminal_id: "T1", agent_status: "working" }), a({ terminal_id: "T2", agent: "codex" })], "w1:T1");
		const { pages, deps } = setup(store);
		expect(await openFlowMenu(deps, DEFAULT_FLOW_COMMANDS)).toBe("alert");
		expect(pages.current()).toBeNull();
	});

	it("alerts when offline", async () => {
		const store = storeWith([a({ terminal_id: "T1" })], "w1:T1");
		store.online = false;
		const { pages, deps } = setup(store);
		expect(await openFlowMenu(deps, DEFAULT_FLOW_COMMANDS)).toBe("alert");
		expect(pages.current()).toBeNull();
	});

	it("alerts when focus cannot be re-read", async () => {
		const store = storeWith([a({ terminal_id: "T1" })], "w1:T1");
		const { pages, deps } = setup(
			store,
			vi.fn(async () => {
				throw new Error("no app");
			}),
		);
		expect(await openFlowMenu(deps, DEFAULT_FLOW_COMMANDS)).toBe("alert");
		expect(pages.current()).toBeNull();
	});
});

describe("tiles", () => {
	it("reads an unknown kind as plan", () => {
		expect(tileKind(undefined)).toBe("plan");
		expect(tileKind("nope")).toBe("plan");
		expect(tileKind("evals")).toBe("waiting");
		expect(tileKind("goals")).toBe("working");
	});

	it("Plan shows the focused project's percent", () => {
		const store = storeWith([a({ terminal_id: "T1", plan: { done: 1, total: 4 } })], "w1:T1");
		const face = tileBoardFace("plan", store);
		expect(faceState(face)).toBe("tile");
		expect(face).toContain(">25%<");
	});

	it("Plan is empty with no plan reported", () => {
		const store = storeWith([a({ terminal_id: "T1" })], "w1:T1");
		expect(faceState(tileBoardFace("plan", store))).toBe("tile-empty");
	});

	it("Idle agents count toward neither queue", () => {
		const store = storeWith([a({ terminal_id: "T1", plan: { done: 1, total: 4 } })], "w1:T1");
		expect(tileBoardFace("waiting", store)).toContain(">0<");
		expect(tileBoardFace("working", store)).toContain(">0<");
	});

	function tileDeps(store: AgentStore) {
		return { store, pages: new PageController(), focus: vi.fn(async () => {}) };
	}

	it("a Plan press opens the focused project's page", async () => {
		const store = storeWith([a({ terminal_id: "T1" })], "w1:T1");
		const deps = tileDeps(store);
		expect(await pressTile("plan", deps)).toBe("none");
		expect(deps.pages.current()?.id).toBe("project:/x/a");
	});

	it("a Plan press alerts with no focused project", async () => {
		const store = storeWith([a({ terminal_id: "T1" })]);
		const deps = tileDeps(store);
		expect(await pressTile("plan", deps)).toBe("alert");
		expect(deps.pages.current()).toBeNull();
	});

	it("empty queues stay on the board", async () => {
		const store = storeWith([a({ terminal_id: "T1" })], "w1:T1");
		for (const kind of ["waiting", "working"] as const) {
			const deps = tileDeps(store);
			expect(await pressTile(kind, deps)).toBe("none");
			expect(deps.pages.current()).toBeNull();
		}
	});
});

describe("startSwarmTriage", () => {
	function deps(store: AgentStore, over: { refresh?: () => Promise<void>; openSpace?: (o: { name: string; folder: string; task: string }) => Promise<void> } = {}) {
		return {
			store,
			pages: new PageController(),
			refresh: vi.fn(over.refresh ?? (async () => {})),
			openSpace: vi.fn(over.openSpace ?? (async () => {})),
		};
	}

	it("opens a swarm space on the focused project whose orchestrator triages its issues", async () => {
		const d = deps(storeWith([a({ terminal_id: "t1" })], "w1:t1"));
		expect(await startSwarmTriage(d)).toBe("ok");
		expect(d.refresh).toHaveBeenCalledOnce();
		expect(d.openSpace).toHaveBeenCalledWith({ name: "swarm: a", folder: "/x/a", task: SWARM_PLAN_TASK });
		expect(SWARM_PLAN_TASK).toBe("/rocalto-skills:swarm --plan");
	});

	it("alerts and opens nothing with no focused project", async () => {
		const d = deps(storeWith([a({ terminal_id: "t1" })], null));
		expect(await startSwarmTriage(d)).toBe("alert");
		expect(d.openSpace).not.toHaveBeenCalled();
	});

	it("alerts and opens nothing when offline or when focus cannot be re-read", async () => {
		const offline = storeWith([a({ terminal_id: "t1" })], "w1:t1");
		offline.online = false;
		const d1 = deps(offline);
		expect(await startSwarmTriage(d1)).toBe("alert");
		expect(d1.openSpace).not.toHaveBeenCalled();
		const d2 = deps(storeWith([a({ terminal_id: "t1" })], "w1:t1"), { refresh: async () => Promise.reject(new Error("no app")) });
		expect(await startSwarmTriage(d2)).toBe("alert");
		expect(d2.openSpace).not.toHaveBeenCalled();
	});

	it("alerts when Herdr cannot open the space", async () => {
		const d = deps(storeWith([a({ terminal_id: "t1" })], "w1:t1"), { openSpace: async () => Promise.reject(new Error("tab failed")) });
		expect(await startSwarmTriage(d)).toBe("alert");
	});
});

describe("swarmSpaceName", () => {
	it("names the space after the project's folder", () => {
		expect(swarmSpaceName("/Users/me/src/herdr-office")).toBe("swarm: herdr-office");
		expect(swarmSpaceName("/Users/me/src/herdr-office/")).toBe("swarm: herdr-office");
	});
});

it("opens a live queue without a project and rejects offline presses", async () => {
	const store = storeWith([a({ terminal_id: "build", agent_status: "working" })]);
	const deps = { store, pages: new PageController(), focus: vi.fn(async () => {}) };
	await pressTile("working", deps);
	expect(deps.pages.current()?.id).toBe("working");
	deps.pages.close();
	store.online = false;
	expect(await pressTile("working", deps)).toBe("alert");
	expect(deps.pages.current()).toBeNull();
});
