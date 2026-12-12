import { describe, expect, it, vi } from "vitest";
import { thresholdsFrom } from "../src/actions/next-settings";
import { pressAgent, type AgentPressDeps } from "../src/actions/press-agent";
import { DEFAULT_THRESHOLDS } from "../src/core/advisory";
import { PageController } from "../src/core/pages";
import { AgentStore, type SnapshotInput } from "../src/core/store";
import type { AgentStatus } from "../src/core/types";

type A = SnapshotInput["agents"][number];
function a(id: string, status: AgentStatus, blockedKind: string | null = null): A {
	return { pane_id: `w1:${id}`, terminal_id: id, agent: "claude", name: id, agent_status: status, blocked_kind: blockedKind, state_change_seq: 1, cwd: null, tab_id: "w1:t1", workspace_id: "w1", plan: null };
}

const QUESTION = [" ☐ Colour", "", "Pick a colour.", "", "❯ 1. Red", "  2. Green", "  3. Type something.", "────", "  4. Chat about this", "", "Enter to select · ↑/↓ to navigate · Esc to cancel"].join("\n");

function setup(status: AgentStatus, context: number, blockedKind: string | null = null, screen = QUESTION) {
	const store = new AgentStore();
	store.applySnapshot({ agents: [a("T1", status, blockedKind)], tabs: [], workspaces: [], focused_pane_id: null });
	store.online = true;
	store.applyContext("T1", context);
	const pages = new PageController();
	const answer = { store, readScreen: vi.fn(async (_t: string) => screen), pressKeys: vi.fn(async () => {}), settle: vi.fn(async () => {}) };
	const deps: AgentPressDeps = { store, pages, focus: vi.fn(async () => {}), split: { store, settleThenSend: vi.fn(async () => true) }, answer };
	return { store, pages, deps, answer };
}

describe("pressAgent", () => {
	it("focuses an advisory agent, then opens its split page", async () => {
		const { store, pages, deps } = setup("working", 85);
		expect(await pressAgent(store.byTerminalId("T1")!, deps)).toBe(true);
		expect(deps.focus).toHaveBeenCalledWith("w1:T1");
		expect(pages.current()?.id).toBe("split:T1");
	});

	it("only focuses an agent that is not advisory", async () => {
		const { store, pages, deps } = setup("working", 10);
		expect(await pressAgent(store.byTerminalId("T1")!, deps)).toBe(true);
		expect(deps.focus).toHaveBeenCalledWith("w1:T1");
		expect(pages.current()).toBeNull();
	});

	it("a blocked agent drawn as advisory only jumps", async () => {
		const { store, pages, deps } = setup("blocked", 85);
		const drawn = { ...store.byTerminalId("T1")!, advisory: true };
		expect(await pressAgent(drawn, deps)).toBe(true);
		expect(pages.current()).toBeNull();
	});

	it("acts on the agent as drawn, even if it stopped being advisory since", async () => {
		const { store, pages, deps } = setup("working", 85);
		const drawn = store.byTerminalId("T1")!;
		store.keepGoing("T1");
		await pressAgent(drawn, deps);
		expect(pages.current()?.id).toBe("split:T1");
	});

	it("a failed focus reports false and opens nothing", async () => {
		const { store, pages, deps } = setup("working", 85);
		deps.focus = vi.fn(async () => Promise.reject(new Error("no app")));
		expect(await pressAgent(store.byTerminalId("T1")!, deps)).toBe(false);
		expect(pages.current()).toBeNull();
	});

	it("focuses an agent blocked on a question, then opens its answer page", async () => {
		const { store, pages, deps, answer } = setup("blocked", 10, "question");
		const order: string[] = [];
		deps.focus = vi.fn(async () => void order.push("focus"));
		answer.readScreen.mockImplementation(async () => (order.push("read"), QUESTION));
		expect(await pressAgent(store.byTerminalId("T1")!, deps)).toBe(true);
		expect(order).toEqual(["focus", "read"]);
		expect(answer.readScreen).toHaveBeenCalledWith("T1");
		expect(pages.current()?.id).toBe("answer:T1");
		expect(answer.pressKeys).not.toHaveBeenCalled();
	});

	it("an agent blocked on a permission prompt only jumps, without reading its screen", async () => {
		const { store, pages, deps, answer } = setup("blocked", 10, "permission");
		expect(await pressAgent(store.byTerminalId("T1")!, deps)).toBe(true);
		expect(answer.readScreen).not.toHaveBeenCalled();
		expect(pages.current()).toBeNull();
	});

	it("a blocked agent with no known kind only jumps", async () => {
		const { store, pages, deps, answer } = setup("blocked", 10, null);
		await pressAgent(store.byTerminalId("T1")!, deps);
		expect(answer.readScreen).not.toHaveBeenCalled();
		expect(pages.current()).toBeNull();
	});

	it("a question screen with no menu that parses only jumps", async () => {
		const { store, pages, deps } = setup("blocked", 10, "question", "⏺ something else");
		expect(await pressAgent(store.byTerminalId("T1")!, deps)).toBe(true);
		expect(pages.current()).toBeNull();
	});

	it("a screen read that fails only jumps", async () => {
		const { store, pages, deps, answer } = setup("blocked", 10, "question");
		answer.readScreen.mockRejectedValue(new Error("gone"));
		expect(await pressAgent(store.byTerminalId("T1")!, deps)).toBe(true);
		expect(pages.current()).toBeNull();
	});

	it("a failed focus reads nothing and opens nothing", async () => {
		const { store, pages, deps, answer } = setup("blocked", 10, "question");
		deps.focus = vi.fn(async () => Promise.reject(new Error("no app")));
		expect(await pressAgent(store.byTerminalId("T1")!, deps)).toBe(false);
		expect(answer.readScreen).not.toHaveBeenCalled();
		expect(pages.current()).toBeNull();
	});

	it("opens no answer page if the agent was answered while the screen was read", async () => {
		const { store, pages, deps, answer } = setup("blocked", 10, "question");
		answer.readScreen.mockImplementation(async () => {
			store.applySnapshot({ agents: [a("T1", "working")], tabs: [], workspaces: [], focused_pane_id: null });
			return QUESTION;
		});
		await pressAgent(store.byTerminalId("T1")!, deps);
		expect(pages.current()).toBeNull();
	});

	it("does not replace a page opened while the screen was read", async () => {
		const { store, pages, deps, answer } = setup("blocked", 10, "question");
		const other = { id: "other", slots: () => [] };
		answer.readScreen.mockImplementation(async () => (pages.open(other), QUESTION));
		await pressAgent(store.byTerminalId("T1")!, deps);
		expect(pages.current()).toBe(other);
	});

	it("a blocked agent that is not Claude only jumps", async () => {
		const { store, pages, deps, answer } = setup("blocked", 10, "question");
		store.applySnapshot({ agents: [{ ...a("T1", "blocked", "question"), agent: "codex" }], tabs: [], workspaces: [], focused_pane_id: null });
		await pressAgent(store.byTerminalId("T1")!, deps);
		expect(answer.readScreen).not.toHaveBeenCalled();
		expect(pages.current()).toBeNull();
	});

	it("marks a done agent seen", async () => {
		const { store, deps } = setup("done", 10);
		await pressAgent(store.byTerminalId("T1")!, deps);
		expect(store.byTerminalId("T1")!.seen).toBe(true);
	});
});

describe("thresholdsFrom", () => {
	it("uses the defaults for missing settings", () => expect(thresholdsFrom({})).toEqual(DEFAULT_THRESHOLDS));
	it("takes numbers and numeric strings", () => expect(thresholdsFrom({ splitAt: 75, planBelow: "60", finalAt: 95 })).toEqual({ splitAt: 75, planBelow: 60, finalAt: 95 }));
	it("clamps each to 1–100", () => expect(thresholdsFrom({ splitAt: 0, planBelow: 250, finalAt: -5 })).toEqual({ splitAt: 1, planBelow: 100, finalAt: 1 }));
	it("falls back to the default for anything that is not a number", () =>
		expect(thresholdsFrom({ splitAt: "abc", planBelow: null, finalAt: "" })).toEqual(DEFAULT_THRESHOLDS));
});
