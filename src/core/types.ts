export type AgentStatus = "idle" | "working" | "blocked" | "done" | "unknown";

export interface PlanProgress {
	done: number;
	total: number;
}

export interface AgentView {
	/** Stable key across pane moves. */
	terminalId: string;
	/** Current herdr pane id, e.g. "w1:p2". */
	paneId: string;
	/** herdr `agent` kind, e.g. "claude". */
	kind: string | null;
	status: AgentStatus;
	/** Resolved display label. */
	label: string;
	/** Monotonic sequence number of when it entered its current status. */
	enteredAt: number;
	/** Wall-clock ms when it entered its current status, or null when unknown. */
	since: number | null;
	/** Herdr.app is showing this agent. */
	focused: boolean;
	/** Only meaningful for "done": the user has looked at it. */
	seen: boolean;
	/** Plan steps done out of total, or null when the agent reports no plan. */
	plan: PlanProgress | null;
	/** Percent of the context window in use, or null when unknown. */
	context: number | null;
	/** The agent is unlikely to fit the rest of its work in its context. */
	advisory: boolean;
	/** Working directory reported by Herdr, or null when unknown. */
	cwd: string | null;
	/** Git repository root of `cwd`, or null when unknown or not in one. */
	project: string | null;
	/** While blocked, what on: Herdr Core's status `kind`, e.g. "question" or "permission". Null otherwise or when unknown. */
	blockedKind: string | null;
}
