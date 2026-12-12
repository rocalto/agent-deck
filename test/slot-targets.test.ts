import { describe, expect, it } from "vitest";
import { slotAssignment } from "../src/actions/render";
import { SlotTargets } from "../src/actions/slot-targets";
import { AgentStore, type SnapshotInput } from "../src/core/store";

type A = SnapshotInput["agents"][number];
function a(p: Partial<A> & { pane_id: string; terminal_id: string }): A {
	return { agent: "claude", name: null, agent_status: "working", state_change_seq: 1, cwd: "/x/proj", tab_id: "w1:t1", workspace_id: "w1", plan: null, ...p };
}
function snap(agents: A[]): SnapshotInput {
	return { agents, tabs: [{ tab_id: "w1:t1", label: "1" }], workspaces: [{ workspace_id: "w1", label: "~" }], focused_pane_id: null };
}

function onlineStore(agents: A[]): AgentStore {
	const s = new AgentStore();
	s.applySnapshot(snap(agents));
	s.online = true;
	return s;
}

describe("SlotTargets", () => {
	it("press targets the agent drawn on the key, even after the attention order changed", () => {
		const store = onlineStore([a({ pane_id: "w1:p1", terminal_id: "T1", name: "api" }), a({ pane_id: "w1:p2", terminal_id: "T2", name: "web", state_change_seq: 2 })]);
		const targets = new SlotTargets();
		targets.recordDrawn("key-1", slotAssignment(store.agents(), 9)[0].agent);

		// "web" goes blocked and jumps to slot 1, but the key hasn't been redrawn yet.
		store.applyStatus("w1:p2", "blocked");
		expect(slotAssignment(store.agents(), 9)[0].agent?.label).toBe("web");

		expect(targets.target("key-1", store)?.label).toBe("api");
	});

	it("no target once the drawn agent has exited, even if another agent now fills the slot", () => {
		const store = onlineStore([a({ pane_id: "w1:p1", terminal_id: "T1", name: "api" }), a({ pane_id: "w1:p2", terminal_id: "T2", name: "web", state_change_seq: 2 })]);
		const targets = new SlotTargets();
		targets.recordDrawn("key-1", slotAssignment(store.agents(), 9)[0].agent);

		store.applySnapshot(snap([a({ pane_id: "w1:p2", terminal_id: "T2", name: "web", state_change_seq: 2 })]));

		expect(targets.target("key-1", store)).toBeUndefined();
	});

	it("no target once the key is redrawn as the +N overflow key", () => {
		const store = onlineStore(Array.from({ length: 10 }, (_, i) => a({ pane_id: `w1:p${i}`, terminal_id: `T${i}`, name: `a${i}`, state_change_seq: i })));
		const targets = new SlotTargets();
		targets.recordDrawn("key-9", store.agents()[0]);

		const ninth = slotAssignment(store.agents(), 9)[8];
		expect(ninth).toEqual({ overflow: 2 });
		targets.recordDrawn("key-9", ninth.agent);

		expect(targets.target("key-9", store)).toBeUndefined();
	});

	it("no target while offline", () => {
		const store = onlineStore([a({ pane_id: "w1:p1", terminal_id: "T1", name: "api" })]);
		const targets = new SlotTargets();
		targets.recordDrawn("key-1", slotAssignment(store.agents(), 9)[0].agent);

		store.online = false;

		expect(targets.target("key-1", store)).toBeUndefined();
	});

	it("remembers whether the key was drawn violet, not what the agent is now", () => {
		const store = onlineStore([a({ pane_id: "w1:p1", terminal_id: "T1", name: "api" })]);
		store.applyContext("T1", 85);
		const targets = new SlotTargets();
		targets.recordDrawn("key-1", store.byTerminalId("T1"));
		expect(targets.drewAdvisory("key-1")).toBe(true);

		store.keepGoing("T1");
		expect(store.byTerminalId("T1")!.advisory).toBe(false);
		expect(targets.drewAdvisory("key-1")).toBe(true);

		targets.recordDrawn("key-1", store.byTerminalId("T1"));
		expect(targets.drewAdvisory("key-1")).toBe(false);
	});

	it("a blocked agent is drawn as blocked, not violet", () => {
		const store = onlineStore([a({ pane_id: "w1:p1", terminal_id: "T1", name: "api", agent_status: "blocked" })]);
		const targets = new SlotTargets();
		targets.recordDrawn("key-1", { ...store.byTerminalId("T1")!, advisory: true });
		expect(targets.drewAdvisory("key-1")).toBe(false);
	});

	it("an empty key was not drawn violet", () => {
		const targets = new SlotTargets();
		targets.recordDrawn("key-1", undefined);
		expect(targets.drewAdvisory("key-1")).toBe(false);
		expect(targets.drewAdvisory("key-2")).toBe(false);
	});
});

it("clears More when the key goes blank or disappears", () => {
	const targets = new SlotTargets();
	targets.recordDrawn("slot", undefined, 6);
	expect(targets.showsOverflow("slot")).toBe(true);
	targets.recordDrawn("slot", undefined);
	expect(targets.showsOverflow("slot")).toBe(false);
	targets.recordDrawn("slot", undefined, 6);
	targets.forget("slot");
	expect(targets.showsOverflow("slot")).toBe(false);
});
