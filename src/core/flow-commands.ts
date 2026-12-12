import type { AgentView } from "./types";

export interface FlowCommand {
	label: string;
	command: string;
}

export const DEFAULT_FLOW_COMMANDS: readonly FlowCommand[] = Object.freeze([
	{ label: "grill", command: "/mattpocock-skills:grill-with-docs" },
	{ label: "spec", command: "/mattpocock-skills:to-spec" },
	{ label: "tickets", command: "/mattpocock-skills:to-tickets" },
	{ label: "implement", command: "/mattpocock-skills:implement" },
	{ label: "tdd", command: "/mattpocock-skills:tdd" },
	{ label: "review", command: "/mattpocock-skills:code-review" },
	{ label: "pr", command: "/mattpocock-skills:pr" },
	{ label: "handoff", command: "/mattpocock-skills:handoff" },
	{ label: "retro", command: "/mattpocock-skills:retro" },
]);

/** One command per line as `label = command`. Lines without both sides are skipped. No valid line gives the defaults. */
export function parseCommandList(text: string | null | undefined): FlowCommand[] {
	const commands: FlowCommand[] = [];
	for (const line of (text ?? "").split("\n")) {
		const eq = line.indexOf("=");
		if (eq < 0) continue;
		const label = line.slice(0, eq).trim();
		const command = line.slice(eq + 1).trim();
		if (label && command) commands.push({ label, command });
	}
	return commands.length > 0 ? commands : [...DEFAULT_FLOW_COMMANDS];
}

/** A Claude agent that is idle or done: the only kind text may be sent to. */
export function isEligible(a: AgentView): boolean {
	return a.kind === "claude" && (a.status === "idle" || a.status === "done");
}

/** Remembers the last command this deck sent to each agent. */
export class SentLog {
	private readonly last = new Map<string, string>();

	record(terminalId: string, command: string): void {
		this.last.set(terminalId, command);
	}

	/** Index in `commands` of the one after the last sent; null when none was sent, it is not in the list, or it was the last. */
	nextIndex(terminalId: string, commands: readonly FlowCommand[]): number | null {
		const sent = this.last.get(terminalId);
		if (sent === undefined) return null;
		const i = commands.findIndex((c) => c.command === sent);
		return i < 0 || i === commands.length - 1 ? null : i + 1;
	}

	forget(terminalId: string): void {
		this.last.delete(terminalId);
	}

	/** Forget every terminal not in `terminalIds`. */
	retain(terminalIds: Iterable<string>): void {
		const keep = new Set(terminalIds);
		for (const id of [...this.last.keys()]) if (!keep.has(id)) this.last.delete(id);
	}
}
