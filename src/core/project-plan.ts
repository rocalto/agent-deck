import type { AgentView } from "./types";

/** Whole percent of steps done across the project's agents that report a plan; null with no project or no plan. */
export function projectPlan(agents: AgentView[], project: string | null): number | null {
	if (project === null) return null;
	let done = 0;
	let total = 0;
	for (const a of agents) {
		if (a.project !== project || !a.plan) continue;
		done += a.plan.done;
		total += a.plan.total;
	}
	// Rounded down, so 100% means every step is done.
	return total > 0 ? Math.floor((done / total) * 100) : null;
}
