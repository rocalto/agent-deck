import { describe, expect, it } from "vitest";
import { afterKeepGoing, DEFAULT_THRESHOLDS as T, nextPhase, showsAdvisory } from "../src/core/advisory";
import type { AgentStatus, PlanProgress } from "../src/core/types";

function shows(phase: Parameters<typeof showsAdvisory>[0], context: number | null, plan: PlanProgress | null = null, status: AgentStatus = "working"): boolean {
	return showsAdvisory(phase, { status, context, plan }, T);
}

describe("showsAdvisory", () => {
	it("armed: working, context at least 80, and no plan or a plan under 70% done", () => {
		expect(shows("armed", 79)).toBe(false);
		expect(shows("armed", 80)).toBe(true);
		expect(shows("armed", 80, { done: 7, total: 10 })).toBe(false);
		expect(shows("armed", 80, { done: 6, total: 10 })).toBe(true);
		expect(shows("armed", 95, null, "idle")).toBe(false);
		expect(shows("armed", null)).toBe(false);
	});
	it("final: working and context at least 92, whatever the plan", () => {
		expect(shows("final", 91)).toBe(false);
		expect(shows("final", 92)).toBe(true);
		expect(shows("final", 92, { done: 9, total: 10 })).toBe(true);
		expect(shows("final", 99, null, "blocked")).toBe(false);
		expect(shows("final", null)).toBe(false);
	});
	it("never shows while snoozed or silenced", () => {
		expect(shows("snoozed", 99)).toBe(false);
		expect(shows("silenced", 99)).toBe(false);
	});
});

describe("nextPhase", () => {
	it("re-arms any phase when context falls below 80", () => {
		for (const p of ["armed", "snoozed", "final", "silenced"] as const) expect(nextPhase(p, 79, T)).toBe("armed");
	});
	it("a snoozed advisory turns final at 92", () => {
		expect(nextPhase("snoozed", 91, T)).toBe("snoozed");
		expect(nextPhase("snoozed", 92, T)).toBe("final");
	});
	it("keeps silenced and armed above 80", () => {
		expect(nextPhase("silenced", 95, T)).toBe("silenced");
		expect(nextPhase("armed", 85, T)).toBe("armed");
	});
	it("leaves the phase alone when context is unknown", () => {
		for (const p of ["armed", "snoozed", "final", "silenced"] as const) expect(nextPhase(p, null, T)).toBe(p);
	});
});

describe("afterKeepGoing", () => {
	it("snoozes an armed advisory and silences a final one", () => {
		expect(afterKeepGoing("armed")).toBe("snoozed");
		expect(afterKeepGoing("final")).toBe("silenced");
		expect(afterKeepGoing("snoozed")).toBe("snoozed");
		expect(afterKeepGoing("silenced")).toBe("silenced");
	});
});
