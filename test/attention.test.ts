import { describe, expect, it } from "vitest";
import { attentionOrder, isWaiting, nextTarget } from "../src/core/attention";
import type { AgentView } from "../src/core/types";

let n = 0;
function agent(p: Partial<AgentView>): AgentView {
	n++;
	return {
		terminalId: `t${n}`,
		paneId: `w1:p${n}`,
		kind: "claude",
		status: "idle",
		label: `a${n}`,
		enteredAt: 0,
		seen: false,
		plan: null,
		context: null,
		advisory: false,
		cwd: null,
		project: null,
		since: null, focused: false, blockedKind: null,
		...p,
	};
}

describe("attention", () => {
	it("orders blocked before done before working before idle before unknown", () => {
		const list = [
			agent({ status: "unknown", label: "u" }),
			agent({ status: "idle", label: "i" }),
			agent({ status: "working", label: "w" }),
			agent({ status: "done", label: "d" }),
			agent({ status: "blocked", label: "b" }),
		];
		expect(attentionOrder(list).map((a) => a.label)).toEqual(["b", "d", "w", "i", "u"]);
	});

	it("orders blocked before advisory before unseen done before working before idle", () => {
		const list = [
			agent({ status: "idle", label: "i" }),
			agent({ status: "working", label: "w" }),
			agent({ status: "done", label: "d" }),
			agent({ status: "working", advisory: true, label: "a" }),
			agent({ status: "blocked", label: "b" }),
		];
		expect(attentionOrder(list).map((a) => a.label)).toEqual(["b", "a", "d", "w", "i"]);
	});

	it("an advisory agent is waiting", () => {
		expect(isWaiting(agent({ status: "working", advisory: true }))).toBe(true);
	});

	it("nextTarget returns an advisory agent when nothing is blocked, and a blocked one ahead of it", () => {
		const adv = agent({ status: "working", advisory: true, enteredAt: 1, label: "adv" });
		expect(nextTarget([agent({ status: "done", enteredAt: 0, label: "d" }), adv])?.label).toBe("adv");
		expect(nextTarget([adv, agent({ status: "blocked", enteredAt: 9, label: "b" })])?.label).toBe("b");
	});

	it("orders blocked agents oldest first", () => {
		const list = [agent({ status: "blocked", enteredAt: 9, label: "new" }), agent({ status: "blocked", enteredAt: 5, label: "old" })];
		expect(attentionOrder(list).map((a) => a.label)).toEqual(["old", "new"]);
	});

	it("seen done agents sort with idle, not with waiting", () => {
		const seenDone = agent({ status: "done", seen: true, label: "seen" });
		expect(isWaiting(seenDone)).toBe(false);
		const list = [agent({ status: "working", label: "w" }), seenDone, agent({ status: "done", label: "fresh" })];
		expect(attentionOrder(list).map((a) => a.label)).toEqual(["fresh", "w", "seen"]);
	});

	it("ties broken by label", () => {
		const list = [agent({ status: "working", enteredAt: 1, label: "web" }), agent({ status: "working", enteredAt: 1, label: "api" })];
		expect(attentionOrder(list).map((a) => a.label)).toEqual(["api", "web"]);
	});

	it("nextTarget returns null when nothing is waiting", () => {
		expect(nextTarget([agent({ status: "working" }), agent({ status: "idle" })])).toBeNull();
	});

	it("nextTarget prefers oldest blocked over older done", () => {
		const target = nextTarget([agent({ status: "done", enteredAt: 1, label: "d" }), agent({ status: "blocked", enteredAt: 7, label: "b" })]);
		expect(target?.label).toBe("b");
	});
});
