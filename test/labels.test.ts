import { describe, expect, it } from "vitest";
import { resolveLabel } from "../src/core/labels";

describe("resolveLabel", () => {
	it("uses name when set", () => {
		expect(resolveLabel({ name: "api", tabLabel: "backend", cwd: "/x/y" })).toBe("api");
	});
	it('falls back to tab label, skipping numeric tab labels like "1"', () => {
		expect(resolveLabel({ name: null, tabLabel: "backend", workspaceLabel: "ws" })).toBe("backend");
		expect(resolveLabel({ name: null, tabLabel: "1", workspaceLabel: "ws" })).toBe("ws");
	});
	it('skips "~" workspace label and uses cwd basename "agent-deck"', () => {
		expect(resolveLabel({ tabLabel: "2", workspaceLabel: "~", cwd: "/Users/x/SRC/agent-deck" })).toBe("agent-deck");
	});
	it('falls back to kind then "agent"', () => {
		expect(resolveLabel({ kind: "claude" })).toBe("claude");
		expect(resolveLabel({})).toBe("agent");
	});
});
