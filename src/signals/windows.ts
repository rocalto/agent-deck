/**
 * Context window in tokens by model id prefix.
 * Source: Anthropic's published model overview (platform.claude.com/docs/en/about-claude/models/overview),
 * as cached in the claude-api skill's model reference on 2026-11-03. Only models listed there are included;
 * a model missing here shows no context mark rather than a guessed one.
 */
export const CONTEXT_WINDOWS: Readonly<Record<string, number>> = {
	"claude-fable-5-2": 1_000_000,
	"claude-mythos-5-2": 1_000_000,
	"claude-fable-5-1": 1_000_000,
	"claude-mythos-5-1": 1_000_000,
	"claude-fable-5": 1_000_000,
	"claude-mythos-5": 1_000_000,
	"claude-opus-5-5": 1_000_000,
	"claude-opus-5": 1_000_000,
	"claude-opus-4-8": 1_000_000,
	"claude-opus-4-7": 1_000_000,
	"claude-opus-4-6": 1_000_000,
	"claude-sonnet-5-5": 1_000_000,
	"claude-sonnet-5": 1_000_000,
	"claude-sonnet-4-6": 1_000_000,
	"claude-haiku-5-5": 1_000_000,
	"claude-haiku-4-5": 200_000,
};

/** Window for the longest table prefix of `model`, or null when no entry matches. */
export function contextWindowFor(model: string): number | null {
	let best: string | null = null;
	for (const prefix of Object.keys(CONTEXT_WINDOWS)) {
		if (model.startsWith(prefix) && (best === null || prefix.length > best.length)) best = prefix;
	}
	return best === null ? null : CONTEXT_WINDOWS[best];
}
