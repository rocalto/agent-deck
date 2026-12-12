import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Animator, animatesAgent, needsAnimation } from "../src/actions/animator";
import type { AgentView } from "../src/core/types";

function agent(status: AgentView["status"], i = 0): AgentView {
	return { terminalId: `T${i}`, paneId: `t${i}`, kind: "claude", status, label: `a${String(i).padStart(2, "0")}`, enteredAt: i, seen: false, plan: null, context: null, advisory: false, cwd: null, project: null, since: null, focused: false, blockedKind: null };
}

describe("Animator", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("ticks at 10 fps while active", () => {
		const frames: number[] = [];
		const a = new Animator((f) => frames.push(f));
		a.setActive(true);
		vi.advanceTimersByTime(1000);
		expect(frames).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
		expect(a.running).toBe(true);
	});

	it("stops ticking when deactivated", () => {
		const fn = vi.fn();
		const a = new Animator(fn);
		a.setActive(true);
		vi.advanceTimersByTime(300);
		a.setActive(false);
		vi.advanceTimersByTime(1000);
		expect(fn).toHaveBeenCalledTimes(3);
		expect(a.running).toBe(false);
	});

	it("setActive(true) twice does not double the rate", () => {
		const fn = vi.fn();
		const a = new Animator(fn);
		a.setActive(true);
		a.setActive(true);
		vi.advanceTimersByTime(1000);
		expect(fn).toHaveBeenCalledTimes(10);
	});
});

describe("animation needs", () => {
	it("animatesAgent only for working and blocked", () => {
		expect(["working", "blocked", "done", "idle", "unknown"].map((s) => animatesAgent(agent(s as AgentView["status"])))).toEqual([true, true, false, false, false]);
		expect(animatesAgent(undefined)).toBe(false);
	});
	it("animatesAgent false for an advisory agent, unless blocked", () => {
		expect(animatesAgent({ ...agent("working"), advisory: true })).toBe(false);
		expect(animatesAgent({ ...agent("blocked"), advisory: true })).toBe(true);
	});
	it("needsAnimation false when offline even if an agent is working", () => {
		expect(needsAnimation([agent("working")], false, 9)).toBe(false);
	});
	it("needsAnimation false when only idle/done agents", () => {
		expect(needsAnimation([agent("idle"), agent("done", 1)], true, 9)).toBe(false);
		expect(needsAnimation([agent("working")], true, 9)).toBe(true);
	});
	it("needsAnimation ignores working agents beyond the 9 shown slots", () => {
		// 11 unseen-done agents sort ahead of the working one, which lands in the "+N" overflow.
		const list = Array.from({ length: 12 }, (_, i) => agent("done", i));
		list[11] = agent("working", 11);
		expect(needsAnimation(list, true, 9)).toBe(false);
	});
});
