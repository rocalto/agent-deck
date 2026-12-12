import { attentionOrder } from "../core/attention";
import { MORE, agentOptionFace, commandFace, summaryFace, targetFace } from "../core/faces";
import { type FlowCommand, isEligible, type SentLog } from "../core/flow-commands";
import type { Page, PageSlot, PressResult } from "../core/pages";
import { pageOf } from "../core/paging";
import type { AgentStore } from "../core/store";

export interface FlowMenuDeps {
	store: AgentStore;
	commands: readonly FlowCommand[];
	canSend?: typeof isEligible;
	sent: SentLog;
	/** Paste text into the agent and press enter. */
	send(terminalId: string, text: string): Promise<void>;
}

type Step = "select" | "command" | "confirm";

/** Slots 2–9 on the confirm step; more targets than this end in a "+N" key. */
const TARGET_SLOTS = 8;

/** True when at least one agent is eligible. */
export function canOpenFlowMenu(store: AgentStore, canSend = isEligible): boolean {
	return store.agents().some(canSend);
}

/** `preselect`: terminal id of the agent on screen; used only if it is eligible. */
export function flowMenu(deps: FlowMenuDeps, preselect?: string | null): Page {
	const { store, commands, sent } = deps;
	const canSend = deps.canSend ?? isEligible;
	const first = preselect ? store.byTerminalId(preselect) : undefined;
	const fastPath = first !== undefined && canSend(first);

	let step: Step = fastPath ? "command" : "select";
	/** Terminal ids, in the order they were picked. */
	let selected: string[] = fastPath ? [first.terminalId] : [];
	/** Has this menu shown the select step? Decides where Back goes from the commands. */
	let shownSelect = !fastPath;
	/** Page of the current step's list. */
	let page = 0;
	/** The command waiting for Confirm. */
	let chosen: FlowCommand | null = null;
	/** Targets whose last send failed, drawn on red. */
	let failed = new Set<string>();

	const eligible = (terminalId: string): boolean => {
		const a = store.byTerminalId(terminalId);
		return a !== undefined && canSend(a);
	};

	const goTo = (next: Step): void => {
		step = next;
		page = 0;
		if (next === "select") shownSelect = true;
		if (next !== "confirm") failed = new Set();
	};

	const drop = (gone: string[]): void => {
		selected = selected.filter((id) => !gone.includes(id));
		for (const id of gone) failed.delete(id);
	};

	/** Drop selected agents that are gone or no longer eligible; an empty selection outside select returns to select. */
	const refresh = (): void => {
		drop(selected.filter((id) => !eligible(id)));
		if (selected.length === 0 && step !== "select") goTo("select");
	};

	const more: PageSlot = {
		face: MORE,
		press: async () => {
			page++;
			return "stay";
		},
	};

	/** Up to nine slots from a list, with "more" on the ninth when it runs over. */
	const paged = <T>(items: T[], slot: (item: T, index: number) => PageSlot): Array<PageSlot | null> => {
		const p = pageOf(items.map((item, index) => ({ item, index })), page);
		const out: Array<PageSlot | null> = p.items.map(({ item, index }) => slot(item, index));
		if (p.more) out.push(more);
		return fill(out);
	};

	const label = (terminalId: string): string => store.byTerminalId(terminalId)?.label ?? "";

	const selectSlots = (): Array<PageSlot | null> =>
		paged(attentionOrder(store.agents()), (agent) => {
			if (!canSend(agent)) return { face: agentOptionFace(agent, false, true) };
			const id = agent.terminalId;
			return {
				face: agentOptionFace(agent, selected.includes(id), false),
				press: async () => {
					if (selected.includes(id)) selected = selected.filter((x) => x !== id);
					else if (eligible(id)) selected = [...selected, id];
					else return "alert";
					return "stay";
				},
			};
		});

	/** One target: send now if it is still eligible. */
	const sendOne = async (terminalId: string, command: FlowCommand): Promise<PressResult> => {
		if (!eligible(terminalId)) {
			drop([terminalId]);
			goTo("select");
			return "alert";
		}
		try {
			await deps.send(terminalId, command.command);
		} catch {
			return "alert";
		}
		sent.record(terminalId, command.command);
		return "ok";
	};

	const commandSlots = (): Array<PageSlot | null> => {
		const targets = [...selected];
		const next = targets.length === 1 ? sent.nextIndex(targets[0], commands) : null;
		return paged([...commands], (command, i) => ({
			face: commandFace(command.label, i === next),
			press: async () => {
				if (targets.length === 1) return sendOne(targets[0], command);
				chosen = command;
				goTo("confirm");
				return "stay";
			},
		}));
	};

	const confirmSlots = (): Array<PageSlot | null> => {
		const slots: Array<PageSlot | null> = [{ face: commandFace(chosen?.label ?? "", false) }];
		const shown = selected.length > TARGET_SLOTS ? selected.slice(0, TARGET_SLOTS - 1) : selected;
		for (const id of shown) slots.push({ face: targetFace(label(id), failed.has(id)) });
		const rest = selected.slice(shown.length);
		if (rest.length) slots.push({ face: targetFace(`+${rest.length}`, rest.some((id) => failed.has(id))) });
		return fill(slots);
	};

	/** Re-check every target, then send to each in turn. Any target no longer eligible stops the send before it starts. */
	const confirm = async (targets: string[], command: FlowCommand): Promise<PressResult> => {
		const ineligible = targets.filter((id) => !eligible(id));
		if (ineligible.length) {
			drop(ineligible);
			return "alert";
		}
		const failures: string[] = [];
		for (const id of targets) {
			// Checked again at the moment of sending; an agent that turned busy since counts as failed.
			if (!eligible(id)) {
				failures.push(id);
				continue;
			}
			try {
				await deps.send(id, command.command);
				sent.record(id, command.command);
			} catch {
				failures.push(id);
			}
		}
		if (failures.length === 0) return "ok";
		selected = failures;
		failed = new Set(failures);
		return "alert";
	};

	const flowKey = (): PageSlot => {
		if (step === "select") {
			const n = selected.length;
			return {
				face: summaryFace(`${n} selected`, n > 0 ? "continue" : "info"),
				press: async () => {
					refresh();
					if (selected.length === 0) return "alert";
					goTo("command");
					return "stay";
				},
			};
		}
		if (step === "command") {
			const text = selected.length === 1 ? `→ ${label(selected[0])}` : `→ ${selected.length}`;
			return {
				face: summaryFace(text, "info"),
				press: async () => {
					goTo("select");
					return "stay";
				},
			};
		}
		const targets = [...selected];
		const command = chosen;
		return {
			face: summaryFace("Confirm", "confirm"),
			press: async () => (command ? confirm(targets, command) : "alert"),
		};
	};

	return {
		id: "flow-menu",
		slots(): Array<PageSlot | null> {
			refresh();
			if (step === "select") return selectSlots();
			if (step === "command") return commandSlots();
			return confirmSlots();
		},
		bottom() {
			refresh();
			return { flow: flowKey() };
		},
		back(): boolean {
			if (step === "confirm") {
				goTo("command");
				return true;
			}
			if (step === "command" && shownSelect) {
				goTo("select");
				return true;
			}
			return false;
		},
	};
}

/** Pad to the nine slot keys. */
function fill(slots: Array<PageSlot | null>): Array<PageSlot | null> {
	return [...slots, ...Array<null>(9 - slots.length).fill(null)];
}
