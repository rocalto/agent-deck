import { describe, expect, it, vi } from "vitest";
import { BLANK, faceState } from "../src/core/faces";
import { AgentStore, type SnapshotInput } from "../src/core/store";
import type { AgentStatus, AgentView } from "../src/core/types";
import { HANDOFF_COMMAND, opensSplitPage, SPLIT_COMMAND, splitPage, type SplitPageDeps } from "../src/pages/split";

type A = SnapshotInput["agents"][number];
function a(p: Partial<A> & { terminal_id: string }): A {
	return { pane_id: `w1:${p.terminal_id}`, agent: "claude", name: "api", agent_status: "working", state_change_seq: 1, cwd: "/x/proj", tab_id: "w1:t1", workspace_id: "w1", plan: null, ...p };
}

/** A store with T1 working at 85% context, so advisory. */
function advisoryStore(extra: A[] = []): AgentStore {
	const s = new AgentStore();
	s.applySnapshot({ agents: [a({ terminal_id: "T1", plan: { done: 2, total: 8 } }), ...extra], tabs: [], workspaces: [], focused_pane_id: null });
	s.online = true;
	s.applyContext("T1", 85);
	return s;
}

function deps(store: AgentStore, sent = true): SplitPageDeps & { settleThenSend: ReturnType<typeof vi.fn> } {
	return { store, settleThenSend: vi.fn(async () => sent) };
}

describe("splitPage", () => {
	it("shows info, Handoff, Split and Keep going, then blanks", () => {
		const store = advisoryStore();
		const slots = splitPage("T1", deps(store)).slots();
		expect(slots).toHaveLength(9);
		expect(faceState(slots[0]!.face)).toBe("info");
		expect(slots[0]!.press).toBeUndefined();
		expect(slots[0]!.face).toContain("85%");
		expect(slots[0]!.face).toContain('data-plan="25"');
		for (const i of [1, 2, 3]) expect(faceState(slots[i]!.face)).toBe("option");
		expect(slots[1]!.face).toContain("Handoff");
		expect(slots[2]!.face).toContain("Split");
		expect(slots[3]!.face).toContain("Keep");
		expect(slots.slice(4)).toEqual([null, null, null, null, null]);
	});

	it("Handoff sends the handoff command, marks acted and closes", async () => {
		const store = advisoryStore();
		const d = deps(store);
		expect(await splitPage("T1", d).slots()[1]!.press!()).toBe("close");
		expect(d.settleThenSend).toHaveBeenCalledWith("T1", HANDOFF_COMMAND);
		expect(store.byTerminalId("T1")!.advisory).toBe(false);
		// Acted: a later reading above the threshold stays quiet.
		store.applyContext("T1", 90);
		expect(store.byTerminalId("T1")!.advisory).toBe(false);
	});

	it("Split sends the split command", async () => {
		const store = advisoryStore();
		const d = deps(store);
		expect(await splitPage("T1", d).slots()[2]!.press!()).toBe("close");
		expect(d.settleThenSend).toHaveBeenCalledWith("T1", SPLIT_COMMAND);
		expect(store.byTerminalId("T1")!.advisory).toBe(false);
	});

	it("a send that did not happen alerts and leaves the agent advisory", async () => {
		const store = advisoryStore();
		expect(await splitPage("T1", deps(store, false)).slots()[1]!.press!()).toBe("alert");
		expect(store.byTerminalId("T1")!.advisory).toBe(true);
	});

	it("an agent gone before the press alerts and sends nothing", async () => {
		const store = advisoryStore();
		const d = deps(store);
		const page = splitPage("T1", d);
		store.applySnapshot({ agents: [], tabs: [], workspaces: [], focused_pane_id: null });
		expect(await page.slots()[1]!.press!()).toBe("alert");
		expect(await page.slots()[2]!.press!()).toBe("alert");
		expect(d.settleThenSend).not.toHaveBeenCalled();
	});

	it("an agent that is not Claude alerts and sends nothing", async () => {
		const store = advisoryStore([a({ terminal_id: "T2", agent: "codex" })]);
		const d = deps(store);
		expect(await splitPage("T2", d).slots()[1]!.press!()).toBe("alert");
		expect(d.settleThenSend).not.toHaveBeenCalled();
	});

	it("Keep going clears advisory and closes", async () => {
		const store = advisoryStore();
		const d = deps(store);
		expect(await splitPage("T1", d).slots()[3]!.press!()).toBe("close");
		expect(store.byTerminalId("T1")!.advisory).toBe(false);
		expect(d.settleThenSend).not.toHaveBeenCalled();
	});

	it("the info key follows the agent while the page is open", () => {
		const store = advisoryStore();
		const page = splitPage("T1", deps(store));
		store.applyContext("T1", 91);
		expect(page.slots()[0]!.face).toContain("91%");
	});
	describe("while a send waits for the agent to settle", () => {
		/** settleThenSend held until `settle` is called. */
		function held(store: AgentStore) {
			let settle: (sent: boolean) => void = () => {};
			const d = { store, settleThenSend: vi.fn(() => new Promise<boolean>((r) => (settle = r))) };
			return { d, settle: (sent: boolean) => settle(sent) };
		}

		it("shows Sending on the pressed key and blanks the other options, none pressable", async () => {
			const store = advisoryStore();
			const h = held(store);
			const page = splitPage("T1", h.d);
			const pressed = page.slots()[1]!.press!();
			const slots = page.slots();
			expect(faceState(slots[0]!.face)).toBe("info");
			expect(slots[1]!.face).toContain("Sending");
			expect(faceState(slots[1]!.face)).toBe("option");
			expect(slots[1]!.press).toBeUndefined();
			expect(slots[2]).toEqual({ face: BLANK });
			expect(slots[3]).toEqual({ face: BLANK });
			h.settle(true);
			expect(await pressed).toBe("close");
		});

		it("Split shows Sending on its own key", async () => {
			const store = advisoryStore();
			const h = held(store);
			const page = splitPage("T1", h.d);
			const pressed = page.slots()[2]!.press!();
			const slots = page.slots();
			expect(slots[1]).toEqual({ face: BLANK });
			expect(slots[2]!.face).toContain("Sending");
			expect(slots[3]).toEqual({ face: BLANK });
			h.settle(true);
			await pressed;
		});

		it("a send that fails restores the options", async () => {
			const store = advisoryStore();
			const h = held(store);
			const page = splitPage("T1", h.d);
			const before = page.slots();
			const pressed = page.slots()[1]!.press!();
			h.settle(false);
			expect(await pressed).toBe("alert");
			const after = page.slots();
			for (const i of [1, 2, 3]) {
				expect(after[i]!.face).toBe(before[i]!.face);
				expect(after[i]!.press).toBeTypeOf("function");
			}
		});

		it("a send that throws restores the options", async () => {
			const store = advisoryStore();
			const d = { store, settleThenSend: vi.fn(async () => Promise.reject<boolean>(new Error("boom"))) };
			const page = splitPage("T1", d);
			await expect(page.slots()[1]!.press!()).rejects.toThrow("boom");
			expect(page.slots()[1]!.face).toContain("Handoff");
		});
	});
});

describe("opensSplitPage", () => {
	const view = (status: AgentStatus, advisory: boolean): AgentView => ({ terminalId: "T1", paneId: "w1:p1", kind: "claude", status, label: "api", enteredAt: 1, seen: false, plan: null, context: 85, advisory, cwd: null, project: null, since: null, focused: false, blockedKind: null });

	it("is true for an advisory agent", () => expect(opensSplitPage(view("working", true))).toBe(true));
	it("is false for an agent that is not advisory", () => expect(opensSplitPage(view("working", false))).toBe(false));
	it("is false for a blocked agent, advisory or not", () => expect(opensSplitPage(view("blocked", true))).toBe(false));
});
