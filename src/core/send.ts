import type { AgentStatus } from "./types";

export interface SettleDeps {
	interrupt(): Promise<void>;
	/** Current status of the agent, or undefined when it is gone. */
	status(): AgentStatus | undefined;
	send(text: string): Promise<void>;
	sleep(ms: number): Promise<void>;
	timeoutMs?: number; // 10000
	pollMs?: number; // 250
}

/** Text only goes to an agent that has stopped and is waiting for input. */
function settled(s: AgentStatus | undefined): boolean {
	return s === "idle" || s === "done";
}

/** Blocked needs the user, and a gone agent has nothing to send to: either way, stop. */
function hopeless(s: AgentStatus | undefined): boolean {
	return s === undefined || s === "blocked";
}

async function sendSafely(text: string, deps: SettleDeps): Promise<boolean> {
	try {
		await deps.send(text);
		return true;
	} catch {
		return false;
	}
}

/** True when the text was sent. Sends only once the agent reports idle or done. */
export async function settleThenSend(text: string, deps: SettleDeps): Promise<boolean> {
	const timeoutMs = deps.timeoutMs ?? 10_000;
	const pollMs = deps.pollMs ?? 250;
	const first = deps.status();
	if (settled(first)) return sendSafely(text, deps);
	if (hopeless(first)) return false;
	try {
		await deps.interrupt();
	} catch {
		return false;
	}
	for (let waited = 0; waited < timeoutMs; ) {
		await deps.sleep(pollMs);
		waited += pollMs;
		const s = deps.status();
		if (settled(s)) return sendSafely(text, deps);
		if (hopeless(s)) return false;
	}
	return false;
}
