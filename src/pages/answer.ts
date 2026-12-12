import { answerFace, BLANK, optionFace, questionInfoFace } from "../core/faces";
import type { Page, PageController, PageSlot, PressResult } from "../core/pages";
import { parseQuestion, type Question } from "../core/question";
import type { AgentStore } from "../core/store";
import type { AgentView } from "../core/types";

/** Slot keys 2–9 hold the options; slot 1 is the info key. */
const OPTION_SLOTS = 8;

export interface AnswerPageDeps {
	store: AgentStore;
	/** The agent's screen and history as text (`herdr-core read <t>`). */
	readScreen(terminalId: string): Promise<string>;
	/** Press keys in the agent's terminal (`herdr-core keys <t> …`). */
	pressKeys(terminalId: string, ...keys: string[]): Promise<void>;
	/** Give the agent a moment (under a second) to take the answer before the screen is read again. */
	settle(): Promise<void>;
}

/** The agent is Claude, blocked on a question (its AskUserQuestion menu), not on a permission prompt. */
export function blockedOnQuestion(agent: AgentView | undefined): boolean {
	return agent?.kind === "claude" && agent.status === "blocked" && agent.blockedKind === "question";
}

/** Open the answer page for an agent blocked on a question, once its screen shows options to press. Nothing otherwise. */
export async function openAnswerPage(terminalId: string, pages: PageController, deps: AnswerPageDeps): Promise<void> {
	if (!blockedOnQuestion(deps.store.byTerminalId(terminalId))) return;
	const question = await readQuestion(terminalId, deps);
	// The read takes a moment: the agent may have been answered, or another page opened, meanwhile.
	if (!question || pages.current() || !blockedOnQuestion(deps.store.byTerminalId(terminalId))) return;
	pages.open(answerPage(terminalId, question, deps));
}

/** The question on the agent's screen, or null when the read fails or no menu with options to press parses. */
export async function readQuestion(terminalId: string, deps: Pick<AnswerPageDeps, "readScreen">): Promise<Question | null> {
	let screen: string;
	try {
		screen = await deps.readScreen(terminalId);
	} catch {
		return null;
	}
	const question = parseQuestion(screen);
	return question && question.options.length > 0 ? question : null;
}

function sameQuestion(a: Question, b: Question): boolean {
	return a.header === b.header && a.options.length === b.options.length && a.options.every((o, i) => o.n === b.options[i].n && o.label === b.options[i].label);
}

/** The options of the question an agent is blocked on, one key each; a press answers it. */
export function answerPage(terminalId: string, initial: Question, deps: AnswerPageDeps): Page {
	const { store } = deps;
	let question = initial;
	// The info key keeps the last known label if the agent goes while the page is open.
	let last = store.byTerminalId(terminalId);
	// The digit being sent, while a press runs.
	let sending: number | null = null;

	const answer = (n: number) => async (): Promise<PressResult> => {
		// A stale page never sends: not if the agent was answered at the keyboard meanwhile.
		if (!blockedOnQuestion(store.byTerminalId(terminalId))) return "close";
		sending = n;
		try {
			// Nor if the screen now shows another question (a multi-question menu moved on).
			const now = await readQuestion(terminalId, deps);
			if (!now) return "close";
			if (!sameQuestion(now, question)) {
				question = now;
				return "stay";
			}
			try {
				await deps.pressKeys(terminalId, String(n));
			} catch {
				return "alert";
			}
			await deps.settle();
			if (!blockedOnQuestion(store.byTerminalId(terminalId))) return "ok";
			// Still blocked on a question: the next one of a multi-question menu, or this one still on screen.
			const next = await readQuestion(terminalId, deps);
			if (!next || sameQuestion(next, question)) return "ok";
			question = next;
			return "stay";
		} finally {
			sending = null;
		}
	};

	return {
		id: `answer:${terminalId}`,
		slots(): Array<PageSlot | null> {
			last = store.byTerminalId(terminalId) ?? last;
			const shown = question.options.slice(0, OPTION_SLOTS);
			const options = shown.map((o): PageSlot => {
				// While a press runs, only the pressed key says so; nothing else can be pressed.
				if (sending === null) return { face: answerFace(o.n, o.label), press: answer(o.n) };
				return { face: sending === o.n ? optionFace("Sending") : BLANK };
			});
			return [{ face: questionInfoFace(last?.label ?? "", question.header) }, ...options, ...Array<null>(OPTION_SLOTS - options.length).fill(null)];
		},
	};
}
