import type { PageController } from "../core/pages";
import type { AgentStore } from "../core/store";
import type { AgentView } from "../core/types";
import { type AnswerPageDeps, openAnswerPage } from "../pages/answer";
import { opensSplitPage, type SplitPageDeps, splitPage } from "../pages/split";

export interface AgentPressDeps {
	store: AgentStore;
	pages: PageController;
	/** Show the agent through the provider. */
	focus(paneId: string): Promise<void>;
	split?: SplitPageDeps;
	answer?: AnswerPageDeps;
}

/**
 * Jump to `agent` as the key drew it; an advisory one also opens its split page, and one blocked on a question its
 * answer page. False when the jump failed. The answer page opens after the jump, so reading the screen never delays it.
 */
export async function pressAgent(agent: AgentView, deps: AgentPressDeps): Promise<boolean> {
	try {
		await deps.focus(agent.paneId);
	} catch {
		return false;
	}
	deps.store.markSeen(agent.paneId);
	if (deps.split && opensSplitPage(agent)) deps.pages.open(splitPage(agent.terminalId, deps.split));
	else if (deps.answer && agent.status === "blocked") await openAnswerPage(agent.terminalId, deps.pages, deps.answer);
	return true;
}
