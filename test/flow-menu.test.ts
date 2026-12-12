import { describe, expect, it, vi } from "vitest";
import { faceState } from "../src/core/faces";
import { withPlanReport } from "../src/core/flow";
import { DEFAULT_FLOW_COMMANDS, type FlowCommand, SentLog } from "../src/core/flow-commands";
import type { Page } from "../src/core/pages";
import { AgentStore, type SnapshotInput } from "../src/core/store";
import { canOpenFlowMenu, flowMenu, type FlowMenuDeps } from "../src/pages/flow-menu";

type A = SnapshotInput["agents"][number];
function a(p: Partial<A> & { terminal_id: string }): A {
	return { pane_id: `w1:${p.terminal_id}`, agent: "claude", name: p.terminal_id.toLowerCase(), agent_status: "idle", state_change_seq: 1, cwd: "/x/proj", tab_id: "w1:t1", workspace_id: "w1", plan: null, ...p };
}

function storeWith(agents: A[]): AgentStore {
	const s = new AgentStore();
	s.applySnapshot({ agents, tabs: [], workspaces: [], focused_pane_id: null });
	s.online = true;
	return s;
}

/** T1 and T2 idle Claude agents, T3 working, T4 a codex agent. */
function defaultStore(): AgentStore {
	return storeWith([
		a({ terminal_id: "T1", state_change_seq: 1 }),
		a({ terminal_id: "T2", state_change_seq: 2 }),
		a({ terminal_id: "T3", agent_status: "working" }),
		a({ terminal_id: "T4", agent: "codex" }),
	]);
}

function deps(store: AgentStore, commands: readonly FlowCommand[] = DEFAULT_FLOW_COMMANDS) {
	const send = vi.fn(async (_terminalId: string, _text: string) => {});
	const d: FlowMenuDeps & { send: typeof send } = { store, commands, sent: new SentLog(), send };
	return d;
}

const REVIEW = DEFAULT_FLOW_COMMANDS.findIndex((c) => c.label === "review");
const IMPLEMENT = DEFAULT_FLOW_COMMANDS.findIndex((c) => c.label === "implement");

/** The page's current step, read from its Flow key and slots. */
function step(page: Page): "select" | "command" | "confirm" {
	const slots = page.slots();
	const flow = page.bottom!().flow!;
	if (faceState(flow.face) === "summary-confirm") return "confirm";
	if (slots.some((s) => s && faceState(s.face).startsWith("command"))) return "command";
	return "select";
}

/** Index of the select slot showing the agent with this label. */
function slotOf(page: Page, label: string): number {
	return page.slots().findIndex((s) => s?.face.includes(`>${label}<`));
}

async function pressFlow(page: Page) {
	return page.bottom!().flow!.press!();
}

describe("canOpenFlowMenu", () => {
	it("is true with an eligible agent", () => expect(canOpenFlowMenu(defaultStore())).toBe(true));
	it("is false with no eligible agent", () => {
		expect(canOpenFlowMenu(storeWith([a({ terminal_id: "T3", agent_status: "working" }), a({ terminal_id: "T4", agent: "codex" })]))).toBe(false);
	});
});

describe("flowMenu fast path", () => {
	it("an eligible preselect starts on the commands; review sends at once", async () => {
		const d = deps(defaultStore());
		const page = flowMenu(d, "T1");
		expect(step(page)).toBe("command");
		expect(page.bottom!().flow!.face).toContain("→ t1");
		expect(await page.slots()[REVIEW]!.press!()).toBe("ok");
		expect(d.send).toHaveBeenCalledTimes(1);
		expect(d.send).toHaveBeenCalledWith("T1", "/mattpocock-skills:code-review");
		expect(d.sent.nextIndex("T1", DEFAULT_FLOW_COMMANDS)).toBe(REVIEW + 1);
	});

	it("implement sends the text with the plan report", async () => {
		const d = deps(defaultStore());
		expect(await flowMenu(d, "T1").slots()[IMPLEMENT]!.press!()).toBe("ok");
		expect(d.send).toHaveBeenCalledWith("T1", withPlanReport("/mattpocock-skills:implement"));
	});

	it("a preselect that is not eligible starts on select with nothing selected", () => {
		const page = flowMenu(deps(defaultStore()), "T3");
		expect(step(page)).toBe("select");
		expect(page.bottom!().flow!.face).toContain(">0 selected<");
	});

	it("no preselect starts on select", () => {
		expect(step(flowMenu(deps(defaultStore())))).toBe("select");
	});

	it("a target that turned working before the press gets nothing and goes to select", async () => {
		const store = defaultStore();
		const d = deps(store);
		const page = flowMenu(d, "T1");
		const press = page.slots()[REVIEW]!.press!;
		store.applyStatus("w1:T1", "working");
		expect(await press()).toBe("alert");
		expect(d.send).not.toHaveBeenCalled();
		expect(step(page)).toBe("select");
	});

	it("a rejected send alerts and stays on the commands", async () => {
		const d = deps(defaultStore());
		d.send.mockRejectedValueOnce(new Error("boom"));
		const page = flowMenu(d, "T1");
		expect(await page.slots()[REVIEW]!.press!()).toBe("alert");
		expect(step(page)).toBe("command");
		expect(d.sent.nextIndex("T1", DEFAULT_FLOW_COMMANDS)).toBeNull();
	});
});

describe("flowMenu select", () => {
	it("all agents in attention order; ineligible ones dimmed with no handler", () => {
		const page = flowMenu(deps(defaultStore()));
		const slots = page.slots();
		expect(slots).toHaveLength(9);
		// Working before idle.
		expect(slots[0]!.face).toContain(">t3<");
		expect(faceState(slots[0]!.face)).toBe("option-dimmed");
		expect(slots[0]!.press).toBeUndefined();
		const t4 = slots[slotOf(page, "t4")]!;
		expect(faceState(t4.face)).toBe("option-dimmed");
		expect(t4.press).toBeUndefined();
		expect(faceState(slots[slotOf(page, "t1")]!.face)).toBe("option-agent");
	});

	it("toggling two agents then Flow shows the commands for both", async () => {
		const page = flowMenu(deps(defaultStore()));
		expect(await page.slots()[slotOf(page, "t1")]!.press!()).toBe("stay");
		expect(await page.slots()[slotOf(page, "t2")]!.press!()).toBe("stay");
		expect(faceState(page.slots()[slotOf(page, "t1")]!.face)).toBe("option-selected");
		expect(page.bottom!().flow!.face).toContain(">2 selected<");
		expect(faceState(page.bottom!().flow!.face)).toBe("summary-continue");
		expect(await pressFlow(page)).toBe("stay");
		expect(step(page)).toBe("command");
		expect(page.bottom!().flow!.face).toContain(">→ 2<");
	});

	it("a second press unselects", async () => {
		const page = flowMenu(deps(defaultStore()));
		await page.slots()[slotOf(page, "t1")]!.press!();
		await page.slots()[slotOf(page, "t1")]!.press!();
		expect(page.bottom!().flow!.face).toContain(">0 selected<");
	});

	it("Flow with none selected alerts", async () => {
		const page = flowMenu(deps(defaultStore()));
		expect(await pressFlow(page)).toBe("alert");
		expect(step(page)).toBe("select");
	});

	it("draws only the Flow bottom key", () => {
		expect(Object.keys(flowMenu(deps(defaultStore())).bottom!())).toEqual(["flow"]);
	});

	it("more pages through the agents", async () => {
		const agents = Array.from({ length: 10 }, (_, i) => a({ terminal_id: `T${i + 1}`, name: `a${String(i + 1).padStart(2, "0")}`, state_change_seq: 1 }));
		const page = flowMenu(deps(storeWith(agents)));
		const slots = page.slots();
		expect(faceState(slots[8]!.face)).toBe("more");
		expect(await slots[8]!.press!()).toBe("stay");
		expect(page.slots()[0]!.face).toContain(">a09<");
	});
});

describe("flowMenu several targets", () => {
	async function twoSelected(d: ReturnType<typeof deps>) {
		const page = flowMenu(d);
		await page.slots()[slotOf(page, "t1")]!.press!();
		await page.slots()[slotOf(page, "t2")]!.press!();
		await pressFlow(page);
		return page;
	}

	it("a command leads to confirm; Confirm sends to both", async () => {
		const d = deps(defaultStore());
		const page = await twoSelected(d);
		expect(await page.slots()[REVIEW]!.press!()).toBe("stay");
		expect(d.send).not.toHaveBeenCalled();
		expect(step(page)).toBe("confirm");
		const slots = page.slots();
		expect(slots[0]!.face).toContain(">review<");
		expect(slots[0]!.press).toBeUndefined();
		expect(faceState(slots[1]!.face)).toBe("target");
		expect(slots[1]!.face).toContain(">t1<");
		expect(slots[2]!.face).toContain(">t2<");
		expect(slots.slice(3)).toEqual([null, null, null, null, null, null]);
		expect(page.bottom!().flow!.face).toContain(">Confirm<");
		expect(await pressFlow(page)).toBe("ok");
		expect(d.send.mock.calls).toEqual([
			["T1", "/mattpocock-skills:code-review"],
			["T2", "/mattpocock-skills:code-review"],
		]);
		expect(d.sent.nextIndex("T1", DEFAULT_FLOW_COMMANDS)).toBe(REVIEW + 1);
		expect(d.sent.nextIndex("T2", DEFAULT_FLOW_COMMANDS)).toBe(REVIEW + 1);
	});

	it("a target turned working before Confirm: nothing sent, alert, and it is dropped", async () => {
		const store = defaultStore();
		const d = deps(store);
		const page = await twoSelected(d);
		await page.slots()[REVIEW]!.press!();
		const confirm = page.bottom!().flow!.press!;
		store.applyStatus("w1:T2", "working");
		expect(await confirm()).toBe("alert");
		expect(d.send).not.toHaveBeenCalled();
		const slots = page.slots();
		expect(slots[1]!.face).toContain(">t1<");
		expect(slots[2]).toBeNull();
	});

	it("a failed send: alert, the failed target drawn failed, and a second Confirm sends only to it", async () => {
		const d = deps(defaultStore());
		d.send.mockImplementation(async (id) => {
			if (id === "T2") throw new Error("boom");
		});
		const page = await twoSelected(d);
		await page.slots()[REVIEW]!.press!();
		expect(await pressFlow(page)).toBe("alert");
		expect(step(page)).toBe("confirm");
		const slots = page.slots();
		expect(faceState(slots[1]!.face)).toBe("target-failed");
		expect(slots[1]!.face).toContain(">t2<");
		expect(slots[2]).toBeNull();
		d.send.mockClear();
		d.send.mockImplementation(async () => {});
		expect(await pressFlow(page)).toBe("ok");
		expect(d.send.mock.calls).toEqual([["T2", "/mattpocock-skills:code-review"]]);
	});

	it("no command is highlighted for two targets", async () => {
		const d = deps(defaultStore());
		d.sent.record("T1", "/mattpocock-skills:code-review");
		const page = await twoSelected(d);
		expect(page.slots().some((s) => s && faceState(s.face) === "command-next")).toBe(false);
	});

	it("more than eight targets collapse into +N on slot 9", async () => {
		const agents = Array.from({ length: 9 }, (_, i) => a({ terminal_id: `T${i + 1}`, name: `a${i + 1}` }));
		const page = flowMenu(deps(storeWith(agents)));
		for (let i = 0; i < 9; i++) await page.slots()[i]!.press!();
		await pressFlow(page);
		await page.slots()[0]!.press!();
		const slots = page.slots();
		expect(slots[7]!.face).toContain(">a7<");
		expect(slots[8]!.face).toContain(">+2<");
	});

	it("a selection emptied while on confirm goes back to select", async () => {
		const store = defaultStore();
		const page = await twoSelected(deps(store));
		await page.slots()[REVIEW]!.press!();
		store.applyStatus("w1:T1", "working");
		store.applyStatus("w1:T2", "working");
		expect(step(page)).toBe("select");
	});
});

describe("flowMenu commands paging", () => {
	it("with eleven commands the ninth slot is more; after it the first slot sends command nine", async () => {
		const commands = Array.from({ length: 11 }, (_, i) => ({ label: `c${i + 1}`, command: `/c${i + 1}` }));
		const d = deps(defaultStore(), commands);
		const page = flowMenu(d, "T1");
		const more = page.slots()[8]!;
		expect(faceState(more.face)).toBe("more");
		expect(await more.press!()).toBe("stay");
		expect(await page.slots()[0]!.press!()).toBe("ok");
		expect(d.send).toHaveBeenCalledWith("T1", "/c9");
	});
});

describe("flowMenu highlight", () => {
	it("the command after the last recorded is highlighted for one target", () => {
		const d = deps(defaultStore());
		d.sent.record("T1", "/mattpocock-skills:code-review");
		const slots = flowMenu(d, "T1").slots();
		const next = slots.findIndex((s) => s && faceState(s.face) === "command-next");
		expect(next).toBe(REVIEW + 1);
		expect(slots.filter((s) => s && faceState(s.face) === "command-next")).toHaveLength(1);
	});

	it("none is highlighted when nothing was sent", () => {
		expect(flowMenu(deps(defaultStore()), "T1").slots().some((s) => s && faceState(s.face) === "command-next")).toBe(false);
	});
});

describe("flowMenu Back", () => {
	it("closes from select", () => {
		expect(flowMenu(deps(defaultStore())).back!()).toBe(false);
	});

	it("from command returns to select when select was shown", async () => {
		const page = flowMenu(deps(defaultStore()));
		await page.slots()[slotOf(page, "t1")]!.press!();
		await pressFlow(page);
		expect(page.back!()).toBe(true);
		expect(step(page)).toBe("select");
		expect(page.bottom!().flow!.face).toContain(">1 selected<");
	});

	it("from command closes on the fast path", () => {
		expect(flowMenu(deps(defaultStore()), "T1").back!()).toBe(false);
	});

	it("from command, after the Flow key went to select and back, returns to select", async () => {
		const page = flowMenu(deps(defaultStore()), "T1");
		await pressFlow(page);
		expect(step(page)).toBe("select");
		await pressFlow(page);
		expect(page.back!()).toBe(true);
		expect(step(page)).toBe("select");
	});

	it("from confirm returns to command", async () => {
		const page = flowMenu(deps(defaultStore()));
		await page.slots()[slotOf(page, "t1")]!.press!();
		await page.slots()[slotOf(page, "t2")]!.press!();
		await pressFlow(page);
		await page.slots()[REVIEW]!.press!();
		expect(page.back!()).toBe(true);
		expect(step(page)).toBe("command");
	});
});
