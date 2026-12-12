import type { AgentStatus, PlanProgress } from "./types";

/** Context percentages: advise from `splitAt` while the plan is under `planBelow` done; show once more at `finalAt` after a snooze. */
export interface Thresholds {
	splitAt: number;
	planBelow: number;
	finalAt: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = { splitAt: 80, planBelow: 70, finalAt: 92 };

/** armed → (Keep going) snoozed → (finalAt) final → (Keep going) silenced; acting silences; context below splitAt re-arms. */
export type AdvisoryPhase = "armed" | "snoozed" | "final" | "silenced";

/** The phase after a context reading; an unknown context changes nothing. */
export function nextPhase(phase: AdvisoryPhase, context: number | null, t: Thresholds): AdvisoryPhase {
	if (context === null) return phase;
	if (context < t.splitAt) return "armed";
	if (phase === "snoozed" && context >= t.finalAt) return "final";
	return phase;
}

/** True when a working agent in this phase should be shown as advisory. */
export function showsAdvisory(phase: AdvisoryPhase, a: { status: AgentStatus; context: number | null; plan: PlanProgress | null }, t: Thresholds): boolean {
	if (a.status !== "working" || a.context === null) return false;
	if (phase === "final") return a.context >= t.finalAt;
	if (phase !== "armed" || a.context < t.splitAt) return false;
	return a.plan === null || a.plan.done * 100 < t.planBelow * a.plan.total;
}

/** The user chose to let the agent carry on. */
export function afterKeepGoing(phase: AdvisoryPhase): AdvisoryPhase {
	if (phase === "armed") return "snoozed";
	if (phase === "final") return "silenced";
	return phase;
}
