import { attentionOrder, isWaiting } from "../core/attention";
import { MORE, slotFace, tileFace } from "../core/faces";
import type { Page, PageSlot, PressResult } from "../core/pages";
import { pageOf } from "../core/paging";
import { projectPlan } from "../core/project-plan";
import type { AgentStore } from "../core/store";
import type { AgentView } from "../core/types";

export interface ProjectPageDeps {
	store: AgentStore;
	/** Show the agent on this pane through the provider. */
	focus(paneId: string): Promise<void>;
}

/** The project's agents in attention order; a press jumps to one and closes the page. */
export function projectPage(project: string, deps: ProjectPageDeps): Page {
	return agentListPage(deps, `project:${project}`, () => deps.store.agents().filter(a => a.project === project), () => {
		const value = projectPlan(deps.store.agents(), project);
		return { plan: { face: tileFace("plan", value === null ? null : `${value}%`, deps.store.online) } };
	});
}

export type QueueKind = "waiting" | "working";

export function queueAgents(store: AgentStore, kind: QueueKind): AgentView[] {
	return store.agents().filter(a => kind === "waiting" ? isWaiting(a) : a.status === "working" && !isWaiting(a));
}

export function queuePage(kind: QueueKind, deps: ProjectPageDeps): Page {
	const agents = () => queueAgents(deps.store, kind);
	return agentListPage(deps, kind, agents, () => ({
		[kind]: { face: tileFace(kind, String(agents().length), deps.store.online) },
	}));
}

function agentListPage(deps: ProjectPageDeps, id: string, agents: () => AgentView[], bottom: Page["bottom"], initialPage = 0): Page {
	const { store } = deps;
	/** Page of the agent list. */
	let page = initialPage;

	const more: PageSlot = {
		face: MORE,
		press: async () => {
			page++;
			return "stay";
		},
	};

	/** Jumps to the agent as drawn; it never opens the split page. */
	const jump = (agent: AgentView): PageSlot => {
		const { paneId } = agent;
		return {
			face: slotFace(agent, 0, store.online),
			press: async (): Promise<PressResult> => {
				try {
					await deps.focus(paneId);
				} catch {
					return "alert";
				}
				store.markSeen(paneId);
				return "close";
			},
		};
	};

	return {
		id,
		slots(): Array<PageSlot | null> {
			const p = pageOf(attentionOrder(agents()), page);
			const out: Array<PageSlot | null> = p.items.map(jump);
			if (p.more) {
				while (out.length < 8) out.push(null);
				out.push(more);
			}
			return [...out, ...Array<null>(9 - out.length).fill(null)];
		},
		bottom,
	};
}

export function overflowPage(deps: ProjectPageDeps): Page {
	return agentListPage(deps, "all", () => deps.store.agents(), () => ({}), 1);
}
