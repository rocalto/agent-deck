import { contextWindowFor } from "./windows";

/** Tokens the model read on its last main-chain turn, which is what the context window holds. */
export interface Usage {
	model: string;
	tokens: number;
}

function usageOf(line: string): Usage | null {
	let v: unknown;
	try {
		v = JSON.parse(line);
	} catch {
		return null; // a line cut mid-write
	}
	const t = v as { type?: unknown; isSidechain?: unknown; message?: { model?: unknown; usage?: Record<string, unknown> } } | null;
	if (!t || t.type !== "assistant" || t.isSidechain === true) return null;
	const model = t.message?.model;
	const u = t.message?.usage;
	if (typeof model !== "string" || model === "<synthetic>" || !u) return null;
	const n = (k: string) => (typeof u[k] === "number" ? (u[k] as number) : 0);
	return { model, tokens: n("input_tokens") + n("cache_read_input_tokens") + n("cache_creation_input_tokens") };
}

/** Last main-chain assistant usage in a chunk of transcript JSONL, else `previous`. Subagent and `<synthetic>` turns are skipped. */
export function lastUsage(text: string, previous: Usage | null = null): Usage | null {
	const lines = text.split("\n");
	for (let i = lines.length - 1; i >= 0; i--) {
		const u = lines[i].trim() ? usageOf(lines[i]) : null;
		if (u) return u;
	}
	return previous;
}

/** Whole percent of the model's window in use; null when the window is unknown or the tokens don't fit it. */
export function contextPercent(usage: Usage | null): number | null {
	if (!usage) return null;
	const window = contextWindowFor(usage.model);
	if (window === null || usage.tokens < 0 || usage.tokens > window) return null;
	return Math.round((usage.tokens / window) * 100);
}
