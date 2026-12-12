import { describe, expect, it } from "vitest";
import { slotAssignment } from "../src/actions/render";
import type { AgentView } from "../src/core/types";

function agents(n: number, status: AgentView["status"] = "working"): AgentView[] {
	return Array.from({ length: n }, (_, i) => ({ terminalId: `T${i}`, paneId: `w1:p${i}`, kind: "claude", status, label: `a${String(i).padStart(2, "0")}`, enteredAt: 0, seen: false, plan: null, context: null, advisory: false, cwd: null, project: null, since: null, focused: false, blockedKind: null }));
}

describe("slotAssignment", () => {
	it("fills slots in attention order", () => {
		const list = agents(3);
		list[2].status = "blocked";
		const slots = slotAssignment(list, 9);
		expect(slots[0].agent?.label).toBe("a02");
		expect(slots[1].agent?.label).toBe("a00");
	});
	it("12 agents into 9 slots gives 8 agents and +4 overflow", () => {
		const slots = slotAssignment(agents(12), 9);
		expect(slots).toHaveLength(9);
		expect(slots.slice(0, 8).every((s) => s.agent && s.overflow === 0)).toBe(true);
		expect(slots[8]).toEqual({ overflow: 4 });
	});
	it("fewer agents than slots leaves empties", () => {
		const slots = slotAssignment(agents(2), 9);
		expect(slots[1].agent).toBeDefined();
		expect(slots[2]).toEqual({ overflow: 0 });
	});
});
