import { BLANK, infoFace, optionFace } from "../core/faces";
import type { Page, PageSlot, PressResult } from "../core/pages";
import type { AgentStore } from "../core/store";
import type { AgentView } from "../core/types";

export const HANDOFF_COMMAND = "/mattpocock-skills:handoff";
export const SPLIT_COMMAND = "/mattpocock-skills:to-tickets Only for the work that is not done yet.";

export interface SplitPageDeps {
	store: AgentStore;
	/** Interrupt if needed, wait, send; true when sent. */
	settleThenSend(terminalId: string, text: string): Promise<boolean>;
}

/** A press on this agent's key opens its split page: advisory, and not blocked (blocked only jumps). */
export function opensSplitPage(agent: AgentView): boolean {
	return agent.advisory && agent.status !== "blocked";
}

/** The decision for an advisory agent: hand off, split the rest into tickets, or keep going. */
export function splitPage(terminalId: string, deps: SplitPageDeps): Page {
	const { store } = deps;
	// The info key keeps the last known details if the agent goes while the page is open.
	let last = store.byTerminalId(terminalId);
	// The option key whose send is waiting for the agent to settle, if any.
	let sending: number | null = null;

	const send = (key: number, text: string) => async (): Promise<PressResult> => {
		if (store.byTerminalId(terminalId)?.kind !== "claude") return "alert";
		sending = key;
		try {
			if (!(await deps.settleThenSend(terminalId, text))) return "alert";
		} finally {
			sending = null;
		}
		store.markActed(terminalId);
		return "close";
	};

	const keepGoing = async (): Promise<PressResult> => {
		store.keepGoing(terminalId);
		return "close";
	};

	return {
		id: `split:${terminalId}`,
		slots(): Array<PageSlot | null> {
			last = store.byTerminalId(terminalId) ?? last;
			const options: PageSlot[] = [
				{ face: optionFace("Handoff"), press: send(1, HANDOFF_COMMAND) },
				{ face: optionFace("Split"), press: send(2, SPLIT_COMMAND) },
				{ face: optionFace("Keep going"), press: keepGoing },
			];
			return [
				{ face: infoFace(last?.label ?? "", last?.context ?? null, last?.plan ?? null) },
				// While a send waits, only the pressed key says so; nothing else can be pressed.
				...options.map((option, i) => (sending === null ? option : sending === i + 1 ? { face: optionFace("Sending") } : { face: BLANK })),
				null,
				null,
				null,
				null,
				null,
			];
		},
	};
}
