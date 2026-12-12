import type { AgentView } from "../core/types";
import { slotAssignment } from "./render";

/** Working spins and blocked pulses; everything else, advisory included, is static. */
export function animatesAgent(a: AgentView | undefined): boolean {
	if (a?.status === "blocked") return true;
	return a?.status === "working" && !a.advisory;
}

/** True when any visible key moves: a shown slot that animates, or a blocked agent (the Next key pulses). */
export function needsAnimation(agents: AgentView[], online: boolean, slots: number): boolean {
	if (!online) return false;
	if (agents.some((a) => a.status === "blocked")) return true;
	return slotAssignment(agents, slots).some((s) => animatesAgent(s.agent));
}

/** A frame clock that only runs while something animates. */
export class Animator {
	private timer?: NodeJS.Timeout;
	private current = 0;

	constructor(
		private readonly onTick: (frame: number) => void,
		private readonly fps = 10,
	) {}

	get frame(): number {
		return this.current;
	}

	get running(): boolean {
		return this.timer !== undefined;
	}

	setActive(active: boolean): void {
		if (active && !this.timer) {
			this.timer = setInterval(() => this.onTick(++this.current), 1000 / this.fps);
		} else if (!active && this.timer) {
			clearInterval(this.timer);
			this.timer = undefined;
		}
	}
}
