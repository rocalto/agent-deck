import { describe, expect, it } from "vitest";
import { activeTerminal, type CoreTerminal, toSnapshot } from "../src/herdrcore/model";

function t(p: Partial<CoreTerminal> & { address: string }): CoreTerminal {
	return {
		state: "live",
		name: null,
		cwd: "/Users/x/SRC/proj",
		labels: { where: "deck-test / api" },
		status: { app: "claude-code", state: "idle" },
		status_ms: 100,
		...p,
	};
}

describe("toSnapshot", () => {
	it("maps live agent terminals to agents keyed by address", () => {
		const s = toSnapshot([t({ address: "t4" })], null);
		expect(s.agents).toEqual([
			expect.objectContaining({ pane_id: "t4", terminal_id: "t4", agent: "claude", name: "api", agent_status: "idle", cwd: "/Users/x/SRC/proj" }),
		]);
	});
	it("maps blocked, working and done states, and anything else to unknown", () => {
		const states = ["blocked", "working", "done", "weird"].map((state, i) => toSnapshot([t({ address: `t${i}`, status: { app: "claude-code", state } })], null).agents[0].agent_status);
		expect(states).toEqual(["blocked", "working", "done", "unknown"]);
	});
	it("carries the blocked kind while blocked only", () => {
		const [question, permission, working] = toSnapshot(
			[
				t({ address: "t1", status: { app: "claude-code", state: "blocked", kind: "question", msg: "input needed" } }),
				t({ address: "t2", status: { app: "claude-code", state: "blocked", kind: "permission" } }),
				t({ address: "t3", status: { app: "claude-code", state: "working", kind: "question" } }),
			],
			null,
		).agents;
		expect([question.blocked_kind, permission.blocked_kind, working.blocked_kind]).toEqual(["question", "permission", null]);
	});
	it("has no blocked kind when the status gives none", () => {
		expect(toSnapshot([t({ address: "t1", status: { app: "claude-code", state: "blocked" } })], null).agents[0].blocked_kind).toBeNull();
	});
	it("skips finished terminals and plain shells without an agent status", () => {
		const s = toSnapshot([t({ address: "t1", state: "finished" }), t({ address: "t2", status: null })], null);
		expect(s.agents).toHaveLength(0);
	});
	it("labels from the tab part of `where`, then the terminal name, then the space", () => {
		const [a, b, c] = toSnapshot(
			[t({ address: "t1", labels: { where: "space / web" } }), t({ address: "t2", name: "reviewer", labels: {} }), t({ address: "t3", labels: { where: "only-space" } })],
			null,
		).agents;
		expect([a.name, b.name, c.name]).toEqual(["web", "reviewer", "only-space"]);
	});
	it("keeps the other agent kinds as their own kind", () => {
		expect(toSnapshot([t({ address: "t1", status: { app: "codex", state: "idle" } })], null).agents[0].agent).toBe("codex");
	});
	it("reads the plan from the deck.plan label, which wins over status progress", () => {
		const s = toSnapshot([t({ address: "t1", labels: { "deck.plan": "2/5" }, status: { app: "claude-code", state: "working", progress: 90 } })], null);
		expect(s.agents[0].plan).toEqual({ done: 2, total: 5 });
	});
	it("falls back to status progress when there is no plan label", () => {
		const s = toSnapshot([t({ address: "t1", labels: {}, status: { app: "claude-code", state: "working", progress: 90 } })], null);
		expect(s.agents[0].plan).toEqual({ done: 90, total: 100 });
	});
	it("has no plan without a usable label or progress", () => {
		const [none, bad] = toSnapshot([t({ address: "t1", labels: {} }), t({ address: "t2", labels: { "deck.plan": "9/2" } })], null).agents;
		expect(none.plan).toBeNull();
		expect(bad.plan).toBeNull();
	});
	it("passes the active terminal through as focus", () => {
		expect(toSnapshot([t({ address: "t4" })], "t4").focused_pane_id).toBe("t4");
	});
});

describe("activeTerminal", () => {
	const ls = {
		spaces: [
			{ active: false, tabs: [{ active: true, terminals: [{ terminal: "t1", app: "claude-code" }] }] },
			{
				active: true,
				tabs: [
					{ active: false, terminals: [{ terminal: "t2", app: "claude-code" }] },
					{ active: true, terminals: [{ terminal: "t3", app: null }, { terminal: "t5", app: "claude-code" }] },
				],
			},
		],
	};
	it("returns the agent terminal in the active tab of the active space", () => {
		expect(activeTerminal(ls)).toBe("t5");
	});
	it("falls back to the first terminal when the tab has no agent", () => {
		expect(activeTerminal({ spaces: [{ active: true, tabs: [{ active: true, terminals: [{ terminal: "t9", app: null }] }] }] })).toBe("t9");
	});
	it("returns null with no spaces", () => {
		expect(activeTerminal({ spaces: [] })).toBeNull();
	});
});
