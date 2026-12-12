import { type AdvisoryPhase, afterKeepGoing, DEFAULT_THRESHOLDS, nextPhase, showsAdvisory, type Thresholds } from "./advisory";
import { resolveLabel } from "./labels";
import type { AgentStatus, AgentView, PlanProgress } from "./types";

/** Complete provider snapshot. Stable terminal IDs may differ from current pane IDs. */
export interface SnapshotInput {
	agents: Array<{
		pane_id: string;
		terminal_id: string;
		agent: string | null;
		name: string | null;
		agent_status: AgentStatus;
		state_change_seq: number;
		cwd: string | null;
		tab_id: string;
		workspace_id: string;
		plan: PlanProgress | null;
		/** Status `kind` while blocked ("question", "permission"), else null or absent. */
		blocked_kind?: string | null;
		/** Wall-clock ms the current status began, when the source knows it. */
		status_since_ms?: number | null;
	}>;
	tabs: Array<{ tab_id: string; label: string }>;
	workspaces: Array<{ workspace_id: string; label: string }>;
	focused_pane_id: string | null;
}

const ATTENTION: AgentStatus[] = ["done", "blocked"];

/** A start time older than this is treated as unknown rather than shown. */
const MAX_SINCE_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function samePlan(a: PlanProgress | null, b: PlanProgress | null): boolean {
	return a?.done === b?.done && a?.total === b?.total;
}

/** Single source of truth for agent state shown on the deck. Keyed by terminal id (stable across pane moves). */
export class AgentStore {
	private byTerminal = new Map<string, AgentView>();
	/** Per terminal, a finished plan hidden because the agent started a new turn; it shows again once the plan changes. */
	private droppedPlans = new Map<string, PlanProgress>();
	/** Per terminal advisory phase; a terminal without one is armed. */
	private phases = new Map<string, AdvisoryPhase>();
	private thresholds: Thresholds = DEFAULT_THRESHOLDS;
	private focused: string | null = null;
	/** Git root per working directory, as resolved so far. */
	private projects = new Map<string, string | null>();
	/** Project of the agent last on screen that had one. */
	private focusProject: string | null = null;
	private seq = 0;
	private isOnline = false;
	private listeners = new Set<() => void>();

	constructor(private readonly now: () => number = Date.now) {}

	get online(): boolean {
		return this.isOnline;
	}
	set online(v: boolean) {
		if (v === this.isOnline) return;
		this.isOnline = v;
		this.emit();
	}

	applySnapshot(s: SnapshotInput): void {
		this.mutate(() => {
			for (const x of s.agents) this.seq = Math.max(this.seq, x.state_change_seq);
			const tabs = new Map(s.tabs.map((t) => [t.tab_id, t.label]));
			const wss = new Map(s.workspaces.map((w) => [w.workspace_id, w.label]));
			const next = new Map<string, AgentView>();
			const dropped = new Map<string, PlanProgress>();
			for (const x of s.agents) {
				const prev = this.byTerminal.get(x.terminal_id);
				let gone = this.droppedPlans.get(x.terminal_id);
				if (gone && !samePlan(gone, x.plan)) gone = undefined;
				const startsWorking = prev !== undefined && prev.status !== "working" && x.agent_status === "working";
				if (startsWorking && x.plan && x.plan.done === x.plan.total) gone = x.plan;
				if (gone) dropped.set(x.terminal_id, gone);
				const label = resolveLabel({ name: x.name, tabLabel: tabs.get(x.tab_id), workspaceLabel: wss.get(x.workspace_id), cwd: x.cwd, kind: x.agent });
				const sameStatus = prev?.status === x.agent_status;
				next.set(x.terminal_id, {
					terminalId: x.terminal_id,
					paneId: x.pane_id,
					kind: x.agent,
					status: x.agent_status,
					label,
					enteredAt: sameStatus ? prev!.enteredAt : prev ? ++this.seq : x.state_change_seq,
					since: sameStatus ? prev!.since : prev ? this.now() : this.plausibleSince(x.status_since_ms),
					focused: x.pane_id === s.focused_pane_id,
					seen: sameStatus ? prev!.seen : false,
					plan: gone ? null : x.plan,
					context: x.agent === "claude" ? (prev?.context ?? null) : null,
					advisory: false,
					cwd: x.cwd,
					project: x.cwd === null ? null : (this.projects.get(x.cwd) ?? null),
					blockedKind: x.agent_status === "blocked" ? (x.blocked_kind ?? null) : null,
				});
			}
			this.byTerminal = next;
			this.droppedPlans = dropped;
			for (const id of this.phases.keys()) if (!next.has(id)) this.phases.delete(id);
			for (const a of next.values()) this.refreshAdvisory(a);
			this.focused = s.focused_pane_id;
			this.seeFocused();
			this.followFocusedProject();
		});
	}

	/** Unknown pane is ignored; the caller reseeds from a snapshot. */
	applyStatus(paneId: string, status: AgentStatus, kind?: string | null): void {
		this.mutate(() => {
			const a = this.byPane(paneId);
			if (!a) return;
			if (kind !== undefined && kind !== null) a.kind = kind;
			if (a.status === status) return;
			a.status = status;
			if (status !== "blocked") a.blockedKind = null;
			a.enteredAt = ++this.seq;
			a.since = this.now();
			if (ATTENTION.includes(status)) a.seen = false;
			this.refreshAdvisory(a);
			this.seeFocused();
		});
	}

	/** Percent of context in use, read for Claude agents only; other kinds and unknown terminals are ignored. */
	applyContext(terminalId: string, context: number | null): void {
		this.mutate(() => {
			const a = this.byTerminal.get(terminalId);
			if (!a || a.kind !== "claude") return;
			a.context = context;
			this.phases.set(terminalId, nextPhase(this.phaseOf(terminalId), context, this.thresholds));
			this.refreshAdvisory(a);
		});
	}

	/** The user let the agent carry on: snooze an advisory, or silence one already shown twice. */
	keepGoing(terminalId: string): void {
		this.setPhase(terminalId, afterKeepGoing(this.phaseOf(terminalId)));
	}

	/** The user acted on the advisory (handoff, split): no advisory until context falls again. */
	markActed(terminalId: string): void {
		this.setPhase(terminalId, "silenced");
	}

	setThresholds(t: Thresholds): void {
		this.mutate(() => {
			this.thresholds = t;
			for (const a of this.byTerminal.values()) this.refreshAdvisory(a);
		});
	}

	/** Records focus; a done agent on that pane becomes seen. Blocked is never cleared by focus. */
	applyFocus(paneId: string | null): void {
		this.mutate(() => {
			this.focused = paneId;
			for (const a of this.byTerminal.values()) a.focused = a.paneId === paneId;
			this.seeFocused();
			this.followFocusedProject();
		});
	}

	/** Records the git root of a working directory, for every agent in it now and later. */
	applyProject(cwd: string, project: string | null): void {
		this.mutate(() => {
			this.projects.set(cwd, project);
			for (const a of this.byTerminal.values()) if (a.cwd === cwd) a.project = project;
			this.followFocusedProject();
		});
	}

	/** A source start time, or null when missing or not believable as a recent wall-clock time. */
	private plausibleSince(ms: number | null | undefined): number | null {
		if (typeof ms !== "number") return null;
		const now = this.now();
		return ms <= now && now - ms <= MAX_SINCE_AGE_MS ? ms : null;
	}

	markSeen(paneId: string): void {
		this.mutate(() => this.seeIfDone(paneId));
	}

	agents(): AgentView[] {
		return [...this.byTerminal.values()].map((a) => ({ ...a }));
	}

	byPane(paneId: string): AgentView | undefined {
		for (const a of this.byTerminal.values()) if (a.paneId === paneId) return a;
		return undefined;
	}

	byTerminalId(terminalId: string): AgentView | undefined {
		const a = this.byTerminal.get(terminalId);
		return a && { ...a };
	}

	focusedPaneId(): string | null {
		return this.focused;
	}

	/** Project of the agent on screen; it keeps its last value while the focused pane has no project. */
	focusedProject(): string | null {
		return this.focusProject;
	}

	onChange(fn: () => void): () => void {
		this.listeners.add(fn);
		return () => this.listeners.delete(fn);
	}

	private phaseOf(terminalId: string): AdvisoryPhase {
		return this.phases.get(terminalId) ?? "armed";
	}

	private setPhase(terminalId: string, phase: AdvisoryPhase): void {
		this.mutate(() => {
			const a = this.byTerminal.get(terminalId);
			if (!a) return;
			this.phases.set(terminalId, phase);
			this.refreshAdvisory(a);
		});
	}

	private refreshAdvisory(a: AgentView): void {
		a.advisory = showsAdvisory(this.phaseOf(a.terminalId), a, this.thresholds);
	}

	private followFocusedProject(): void {
		const project = this.focused ? this.byPane(this.focused)?.project : null;
		if (project) this.focusProject = project;
	}

	/** The user is looking at the focused pane, so a done agent there is seen however it got there. */
	private seeFocused(): void {
		if (this.focused) this.seeIfDone(this.focused);
	}

	private seeIfDone(paneId: string): void {
		const a = this.byPane(paneId);
		if (a && a.status === "done") a.seen = true;
	}

	private signature(): string {
		const rows = [...this.byTerminal.values()].map((a) => [a.terminalId, a.paneId, a.kind, a.status, a.label, a.enteredAt, a.seen, a.plan, a.context, a.advisory, a.cwd, a.project, a.blockedKind]);
		return JSON.stringify([this.focused, this.focusProject, rows]);
	}

	private mutate(fn: () => void): void {
		const before = this.signature();
		fn();
		if (this.signature() !== before) this.emit();
	}

	private emit(): void {
		for (const fn of this.listeners) fn();
	}
}
