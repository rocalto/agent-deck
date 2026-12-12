import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseSession } from "../src/signals/session";
import { contextPercent, lastUsage } from "../src/signals/transcript";
import { contextWindowFor } from "../src/signals/windows";

const fixture = readFileSync(new URL("./fixtures/transcript-basic.jsonl", import.meta.url), "utf8");

function turn(tokens: number, extra: Record<string, unknown> = {}): string {
	return JSON.stringify({ type: "assistant", isSidechain: false, message: { model: "claude-opus-5-5", usage: { input_tokens: tokens, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 } }, ...extra });
}

describe("lastUsage", () => {
	it("sums input, cache read and cache creation tokens of the last main-chain assistant turn", () => {
		expect(lastUsage(fixture)).toEqual({ model: "claude-opus-5-5", tokens: 12 + 60000 + 900 });
	});

	it("ignores a later sidechain turn", () => {
		expect(lastUsage([turn(100), turn(900, { isSidechain: true })].join("\n"))).toEqual({ model: "claude-opus-5-5", tokens: 100 });
	});

	it("ignores a later <synthetic> turn", () => {
		const synthetic = JSON.stringify({ type: "assistant", isSidechain: false, message: { model: "<synthetic>", usage: { input_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 0 } } });
		expect(lastUsage([turn(100), synthetic].join("\n"))).toEqual({ model: "claude-opus-5-5", tokens: 100 });
	});

	it("ignores a final line cut mid-JSON and returns the earlier value", () => {
		const cut = turn(900).slice(0, 40);
		expect(lastUsage(`${turn(100)}\n${cut}`)).toEqual({ model: "claude-opus-5-5", tokens: 100 });
	});

	it("returns previous when the chunk has no usage", () => {
		const prev = { model: "claude-opus-5-5", tokens: 42 };
		expect(lastUsage('{"type":"user","message":{"content":"hi"}}\n', prev)).toBe(prev);
		expect(lastUsage("", prev)).toBe(prev);
		expect(lastUsage("")).toBeNull();
	});
});

describe("contextPercent", () => {
	it("is null for an unknown model or no usage", () => {
		expect(contextPercent({ model: "no-such-model", tokens: 5 })).toBeNull();
		expect(contextPercent(null)).toBeNull();
	});

	it("is the share of the model's window in use", () => {
		const w = contextWindowFor("claude-opus-5-5")!;
		expect(w).toBeGreaterThan(0);
		expect(contextPercent({ model: "claude-opus-5-5", tokens: w / 2 })).toBe(50);
	});

	it("is null when tokens exceed the window, since the window is then wrong", () => {
		const w = contextWindowFor("claude-opus-5-5")!;
		expect(contextPercent({ model: "claude-opus-5-5", tokens: w + 1 })).toBeNull();
	});
});

describe("contextWindowFor", () => {
	it("matches the longest prefix", () => {
		expect(contextWindowFor("claude-haiku-4-5-20251001")).toBe(200_000);
		expect(contextWindowFor("claude-opus-5-5")).toBe(1_000_000);
	});

	it("is null for a model not in the table", () => {
		expect(contextWindowFor("no-such-model")).toBeNull();
		expect(contextWindowFor("claude-")).toBeNull();
	});
});

describe("parseSession", () => {
	it("reads the session id for the matching pid", () => {
		expect(parseSession('{"pid":7,"sessionId":"abc"}', 7)).toEqual({ sessionId: "abc" });
	});

	it("rejects a pid mismatch, a missing session id or broken JSON", () => {
		expect(parseSession('{"pid":8,"sessionId":"abc"}', 7)).toBeNull();
		expect(parseSession('{"pid":7}', 7)).toBeNull();
		expect(parseSession('{"pid":7,"sessionId":""}', 7)).toBeNull();
		expect(parseSession('{"pid":7,"sess', 7)).toBeNull();
		expect(parseSession("null", 7)).toBeNull();
	});
});
