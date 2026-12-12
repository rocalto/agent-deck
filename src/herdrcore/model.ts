import type { SnapshotInput } from "../core/store";
import { parsePlanLabel, planFromProgress } from "../core/plan";
import type { AgentStatus } from "../core/types";

/** The fields we use from a Herdr Core terminal (`herdr-core get --json` / events). */
export interface CoreTerminal {
	address: string;
	state: string; // "live" | "finished"
	name: string | null;
	cwd: string | null;
	labels: Record<string, string>;
	status: { app: string; state: string; kind?: string; msg?: string; progress?: number | null } | null;
	status_ms: number | null;
}

const STATES: AgentStatus[] = ["idle", "working", "blocked", "done"];

/** Herdr Core reports Claude Code as "claude-code"; the flow guard expects "claude". */
function kindOf(app: string): string {
	return app === "claude-code" ? "claude" : app;
}

/** "space / tab" → "tab"; a bare "space" → "space". */
function whereLabel(where: string | undefined): string | null {
	if (!where) return null;
	const parts = where.split(" / ").map((p) => p.trim());
	return parts[parts.length - 1] || null;
}

/** Live terminals that run a recognised agent, as the store's snapshot input. */
export function toSnapshot(terminals: CoreTerminal[], focused: string | null): SnapshotInput {
	const agents = terminals
		.filter((t) => t.state === "live" && t.status?.app)
		.map((t) => {
			const where = t.labels?.where;
			const tab = where?.includes(" / ") ? whereLabel(where) : null;
			const state = t.status!.state as AgentStatus;
			return {
				pane_id: t.address,
				terminal_id: t.address,
				agent: kindOf(t.status!.app),
				name: tab ?? t.name ?? whereLabel(where),
				agent_status: STATES.includes(state) ? state : ("unknown" as AgentStatus),
				state_change_seq: t.status_ms ?? 0,
				cwd: t.cwd,
				tab_id: "",
				workspace_id: "",
				plan: parsePlanLabel(t.labels?.["deck.plan"]) ?? planFromProgress(t.status?.progress),
				blocked_kind: state === "blocked" ? (t.status!.kind ?? null) : null,
				status_since_ms: t.status_ms,
			};
		});
	return { agents, tabs: [], workspaces: [], focused_pane_id: focused };
}

/** Subset of `Herdr ls` output. */
export interface AppLayout {
	spaces: Array<{ active: boolean; tabs: Array<{ active: boolean; terminals: Array<{ terminal: string; app: string | null }> }> }>;
}

/** The terminal Herdr.app is showing: the agent in the active tab of the active space, else its first terminal. */
export function activeTerminal(ls: AppLayout): string | null {
	const tab = ls.spaces.find((s) => s.active)?.tabs.find((t) => t.active);
	if (!tab) return null;
	return (tab.terminals.find((t) => t.app) ?? tab.terminals[0])?.terminal ?? null;
}
