import type { AgentStore } from "../core/store";
import type { AgentView } from "../core/types";
import { opensSplitPage } from "../pages/split";

/**
 * Remembers which agent each slot key last drew, so a press goes to the agent the user saw,
 * not whatever sits in that slot now (the order can change before the redraw reaches the deck).
 */
export class SlotTargets {
	private overflow = new Set<string>();
	private drawn = new Map<string, { terminalId: string; advisory: boolean }>();

	/** Record a finished draw on `keyId`; no agent means an empty or "+N" key. */
	recordDrawn(keyId: string, agent: AgentView | undefined, overflow = 0): void {
		if (overflow > 0) this.overflow.add(keyId);
		else this.overflow.delete(keyId);
		if (agent) this.drawn.set(keyId, { terminalId: agent.terminalId, advisory: opensSplitPage(agent) });
		else this.drawn.delete(keyId);
	}

	showsOverflow(keyId: string): boolean {
		return this.overflow.has(keyId);
	}

	forget(keyId: string): void {
		this.overflow.delete(keyId);
		this.drawn.delete(keyId);
	}

	/** The live agent last drawn on `keyId`, or undefined if there is none to focus. */
	target(keyId: string, store: AgentStore): AgentView | undefined {
		const terminalId = this.drawn.get(keyId)?.terminalId;
		if (!store.online || !terminalId) return undefined;
		return store.byTerminalId(terminalId);
	}

	/** True when `keyId` last drew its agent violet (advisory and not blocked). */
	drewAdvisory(keyId: string): boolean {
		return this.drawn.get(keyId)?.advisory ?? false;
	}
}
