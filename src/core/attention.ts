import type { AgentView } from "./types";

/** True when the agent needs the user: blocked, advisory, or finished and not yet looked at. */
export function isWaiting(a: AgentView): boolean {
	return a.status === "blocked" || a.advisory || (a.status === "done" && !a.seen);
}

function rank(a: AgentView): number {
	if (a.status === "blocked") return 0;
	if (a.advisory) return 1;
	if (a.status === "done" && !a.seen) return 2;
	if (a.status === "working") return 3;
	if (a.status === "idle" || a.status === "done") return 4;
	return 5;
}

/** blocked (oldest first) → advisory → unseen done (oldest first) → working → idle/seen done → unknown; ties by label. */
export function attentionOrder(agents: AgentView[]): AgentView[] {
	return [...agents].sort((a, b) => rank(a) - rank(b) || a.enteredAt - b.enteredAt || a.label.localeCompare(b.label));
}

/** The agent the "Next" key should jump to, or null when nothing is waiting. */
export function nextTarget(agents: AgentView[]): AgentView | null {
	const first = attentionOrder(agents)[0];
	return first && isWaiting(first) ? first : null;
}
