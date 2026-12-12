import { attentionOrder } from "../core/attention";
import type { AgentView } from "../core/types";

export interface SlotContent {
	agent?: AgentView;
	overflow: number;
}

/** First `slots` agents in attention order; if they don't fit, the last slot shows "+N" for the rest. */
export function slotAssignment(agents: AgentView[], slots: number): SlotContent[] {
	const ordered = attentionOrder(agents);
	const fits = ordered.length <= slots;
	return Array.from({ length: slots }, (_, i) => {
		if (!fits && i === slots - 1) return { overflow: ordered.length - (slots - 1) };
		const agent = ordered[i];
		return agent ? { agent, overflow: 0 } : { overflow: 0 };
	});
}

export function svgDataUrl(svg: string): string {
	return `data:image/svg+xml;charset=utf8,${encodeURIComponent(svg)}`;
}
