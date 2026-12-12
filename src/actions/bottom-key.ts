import { BLANK, tileFace } from "../core/faces";
import type { FlowCommand } from "../core/flow-commands";
import type { BottomKey, PageController, PressResult } from "../core/pages";
import { projectPlan } from "../core/project-plan";
import type { AgentStore } from "../core/store";
import { canOpenFlowMenu, type FlowMenuDeps, flowMenu } from "../pages/flow-menu";
import { projectPage, queueAgents, queuePage, type QueueKind } from "../pages/project";

/** What a bottom-row press came to; "none" shows nothing on the key. */
export type KeyResult = PressResult | "none";

export type TileKind = "plan" | QueueKind;

/**
 * The face of a bottom-row key: with a page open, the page's key from its last render (blank when it does not draw it), else the board face.
 * It reads the last render rather than drawing the page again, so the slots keep acting on what they show.
 */
export function bottomFace(pages: PageController, key: BottomKey, boardFace: () => string): string {
	if (!pages.current()) return boardFace();
	return pages.lastRender().bottom[key]?.face ?? BLANK;
}

/** With a page open, the page's handler for the key as last drawn; else the key's own action. */
export function pressBottom(pages: PageController, key: BottomKey, own: () => Promise<KeyResult>): Promise<KeyResult> {
	return pages.current() ? pages.pressBottom(key) : own();
}

/** OK flash for "ok", the alert for "alert"; nothing otherwise. */
export async function showResult(result: KeyResult, key: { showOk(): Promise<void>; showAlert(): Promise<void> }): Promise<void> {
	if (result === "ok") await key.showOk();
	else if (result === "alert") await key.showAlert();
}

export interface FlowKeyDeps {
	store: AgentStore;
	pages: PageController;
	/** Re-read what the provider has selected. */
	refresh(): Promise<void>;
	menu?: Omit<FlowMenuDeps, "commands">;
}

/** The Flow key's own press: re-read focus, then open the menu with the agent on screen preselected. */
export async function openFlowMenu(deps: FlowKeyDeps, commands: readonly FlowCommand[]): Promise<KeyResult> {
	const { store, pages } = deps;
	if (!deps.menu) return "none";
	// Re-read live focus: never preselect an agent from cached focus.
	try {
		await deps.refresh();
	} catch {
		return "alert";
	}
	if (!store.online || !canOpenFlowMenu(store, deps.menu.canSend)) return "alert";
	const paneId = store.focusedPaneId();
	const focused = paneId ? store.byPane(paneId) : undefined;
	pages.open(flowMenu({ ...deps.menu, commands }, focused?.terminalId ?? null));
	return "none";
}

/** What the Swarm key starts: the orchestrator's triage of the project's open issues, which asks before it starts anything. */
export const SWARM_PLAN_TASK = "/rocalto-skills:swarm --plan";

export interface SwarmKeyDeps {
	store: AgentStore;
	pages: PageController;
	/** Re-read what the provider has selected. */
	refresh(): Promise<void>;
	/** Open a space with one Claude tab given `task`. */
	openSpace?(o: { name: string; folder: string; task: string }): Promise<void>;
}

/** The space's name for a swarm on the project at `root`: "swarm: <folder name>". */
export function swarmSpaceName(root: string): string {
	const name = root.replace(/\/+$/, "").split("/").pop();
	return `swarm: ${name || root}`;
}

/**
 * The Swarm key's own press: re-read focus, then open a `swarm: <repo>` space whose orchestrator triages the focused
 * project's open issues and asks for a confirmation before it starts. Alert when offline, with no focused project, or
 * when the provider cannot open the space.
 */
export async function startSwarmTriage(deps: SwarmKeyDeps): Promise<KeyResult> {
	if (!deps.openSpace) return "none";
	try {
		await deps.refresh();
	} catch {
		return "alert";
	}
	const project = deps.store.focusedProject();
	if (!deps.store.online || !project) return "alert";
	try {
		await deps.openSpace({ name: swarmSpaceName(project), folder: project, task: SWARM_PLAN_TASK });
	} catch {
		return "alert";
	}
	return "ok";
}

export function tileKind(v: unknown): TileKind {
	// Existing profiles stored the names of the two unused tiles.
	if (v === "evals" || v === "waiting") return "waiting";
	if (v === "goals" || v === "working") return "working";
	return "plan";
}

/** Plan shows the focused project's percent; the queues span all projects. */
export function tileBoardFace(kind: TileKind, store: AgentStore): string {
	if (kind !== "plan") return tileFace(kind, String(queueAgents(store, kind).length), store.online);
	const value = projectPlan(store.agents(), store.focusedProject());
	return tileFace(kind, value === null ? null : `${value}%`, store.online);
}

export interface TileKeyDeps {
	store: AgentStore;
	pages: PageController;
	/** Show the agent on this pane through the provider. */
	focus(paneId: string): Promise<void>;
}

/** A tile's own press: Plan opens the focused project's page; queue keys open filtered lists. */
export async function pressTile(kind: TileKind, deps: TileKeyDeps): Promise<KeyResult> {
	if (!deps.store.online) return "alert";
	if (kind !== "plan") {
		if (!queueAgents(deps.store, kind).length) return "none";
		deps.pages.open(queuePage(kind, deps));
		return "none";
	}
	const project = deps.store.focusedProject();
	if (!project) return "alert";
	deps.pages.open(projectPage(project, { store: deps.store, focus: deps.focus }));
	return "none";
}
