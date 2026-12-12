import { describe, expect, it, vi } from "vitest";
import { BLANK, faceState } from "../src/core/faces";
import { PageController } from "../src/core/pages";
import type { Question } from "../src/core/question";
import { AgentStore, type SnapshotInput } from "../src/core/store";
import { type AnswerPageDeps, answerPage, blockedOnQuestion, readQuestion } from "../src/pages/answer";

type A = SnapshotInput["agents"][number];
function a(p: Partial<A> & { terminal_id: string }): A {
	return { pane_id: p.terminal_id, agent: "claude", name: "api", agent_status: "blocked", blocked_kind: "question", state_change_seq: 1, cwd: "/home/user/proj", tab_id: "", workspace_id: "", plan: null, ...p };
}

function storeWith(...agents: A[]): AgentStore {
	const s = new AgentStore();
	s.applySnapshot({ agents, tabs: [], workspaces: [], focused_pane_id: null });
	s.online = true;
	return s;
}

function setStatus(store: AgentStore, p: Partial<A>): void {
	store.applySnapshot({ agents: [a({ terminal_id: "T1", ...p })], tabs: [], workspaces: [], focused_pane_id: null });
}

function menu(header: string, labels: string[]): string {
	const options = labels.map((l, i) => `${i === 0 ? "❯" : " "} ${i + 1}. ${l}`);
	const n = labels.length;
	return [` ☐ ${header}`, "", "Pick one.", "", ...options, `  ${n + 1}. Type something.`, "──────", `  ${n + 2}. Chat about this`, "", "Enter to select · ↑/↓ to navigate · Esc to cancel", ""].join("\n");
}

const COLOUR = menu("Colour", ["Red", "Green", "Blue"]);
const SIZE = menu("Size", ["Small", "Large"]);
const colourQ: Question = {
	header: "Colour",
	options: [
		{ n: 1, label: "Red", description: null },
		{ n: 2, label: "Green", description: null },
		{ n: 3, label: "Blue", description: null },
	],
};

/** Deps whose screen reads return `screens` in turn (the last one repeats). */
function deps(store: AgentStore, ...screens: string[]) {
	let i = 0;
	const d = {
		store,
		readScreen: vi.fn(async (_t: string) => screens[Math.min(i++, screens.length - 1)] ?? ""),
		pressKeys: vi.fn(async (_t: string, ..._keys: string[]) => {}),
		settle: vi.fn(async () => {}),
	} satisfies AnswerPageDeps;
	return d;
}

const texts = (face: string) => [...face.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);

describe("blockedOnQuestion", () => {
	it("is true only for an agent blocked on a question", () => {
		const store = storeWith(
			a({ terminal_id: "T1" }),
			a({ terminal_id: "T2", blocked_kind: "permission" }),
			a({ terminal_id: "T3", agent_status: "working" }),
			a({ terminal_id: "T4", blocked_kind: null }),
			a({ terminal_id: "T5", agent: "codex" }),
		);
		expect(["T1", "T2", "T3", "T4", "T5", "T6"].map((t) => blockedOnQuestion(store.byTerminalId(t)))).toEqual([true, false, false, false, false, false]);
	});
});

describe("readQuestion", () => {
	it("reads and parses the agent's screen", async () => {
		const d = deps(storeWith(a({ terminal_id: "T1" })), COLOUR);
		expect(await readQuestion("T1", d)).toEqual(colourQ);
		expect(d.readScreen).toHaveBeenCalledWith("T1");
	});

	it("is null when the read fails", async () => {
		const d = deps(storeWith(a({ terminal_id: "T1" })));
		d.readScreen.mockRejectedValueOnce(new Error("gone"));
		expect(await readQuestion("T1", d)).toBeNull();
	});

	it("is null when no menu parses, or the menu has no options to press", async () => {
		const multi = COLOUR.replace("Enter to select ·", "Enter to select · Space to toggle ·");
		expect(await readQuestion("T1", deps(storeWith(), "⏺ Hello"))).toBeNull();
		expect(await readQuestion("T1", deps(storeWith(), multi))).toBeNull();
	});
});

describe("answerPage", () => {
	it("shows the agent and header, then one key per option, then blanks", () => {
		const page = answerPage("T1", colourQ, deps(storeWith(a({ terminal_id: "T1" }))));
		expect(page.id).toBe("answer:T1");
		const slots = page.slots();
		expect(slots).toHaveLength(9);
		expect(faceState(slots[0]!.face)).toBe("info");
		expect(texts(slots[0]!.face)).toEqual(["api", "Colour"]);
		expect(slots[0]!.press).toBeUndefined();
		expect(slots.slice(1, 4).map((s) => texts(s!.face))).toEqual([["1", "Red"], ["2", "Green"], ["3", "Blue"]]);
		for (const s of slots.slice(1, 4)) expect(faceState(s!.face)).toBe("answer");
		expect(slots.slice(4)).toEqual([null, null, null, null, null]);
	});

	it("shows each option's own number, even when an earlier entry was dropped", () => {
		const q: Question = { header: null, options: [{ n: 2, label: "Yes", description: null }, { n: 4, label: "No", description: null }] };
		const slots = answerPage("T1", q, deps(storeWith(a({ terminal_id: "T1" })))).slots();
		expect(texts(slots[1]!.face)).toEqual(["2", "Yes"]);
		expect(texts(slots[2]!.face)).toEqual(["4", "No"]);
	});

	it("shows the first eight options when there are more", () => {
		const q: Question = { header: null, options: Array.from({ length: 9 }, (_, i) => ({ n: i + 1, label: `o${i + 1}`, description: null })) };
		const slots = answerPage("T1", q, deps(storeWith(a({ terminal_id: "T1" })))).slots();
		expect(slots).toHaveLength(9);
		expect(texts(slots[8]!.face)).toEqual(["8", "o8"]);
	});

	it("a press sends the option's digit, then closes with OK once the agent moves on", async () => {
		const store = storeWith(a({ terminal_id: "T1" }));
		const d = deps(store, COLOUR);
		d.pressKeys.mockImplementation(async () => setStatus(store, { agent_status: "working", blocked_kind: null }));
		const page = answerPage("T1", colourQ, d);
		expect(await page.slots()[2]!.press!()).toBe("ok");
		expect(d.pressKeys).toHaveBeenCalledExactlyOnceWith("T1", "2");
		expect(d.settle).toHaveBeenCalled();
	});

	it("an agent no longer blocked gets nothing, and the page closes", async () => {
		const store = storeWith(a({ terminal_id: "T1" }));
		const d = deps(store, COLOUR);
		const page = answerPage("T1", colourQ, d);
		setStatus(store, { agent_status: "working", blocked_kind: null });
		expect(await page.slots()[1]!.press!()).toBe("close");
		expect(d.pressKeys).not.toHaveBeenCalled();
	});

	it("an agent now blocked on a permission prompt gets nothing, and the page closes", async () => {
		const store = storeWith(a({ terminal_id: "T1" }));
		const d = deps(store, COLOUR);
		const page = answerPage("T1", colourQ, d);
		setStatus(store, { blocked_kind: "permission" });
		expect(await page.slots()[1]!.press!()).toBe("close");
		expect(d.pressKeys).not.toHaveBeenCalled();
	});

	it("an agent that went away gets nothing, and the page closes", async () => {
		const store = storeWith(a({ terminal_id: "T1" }));
		const d = deps(store, COLOUR);
		const page = answerPage("T1", colourQ, d);
		store.applySnapshot({ agents: [], tabs: [], workspaces: [], focused_pane_id: null });
		expect(await page.slots()[1]!.press!()).toBe("close");
		expect(d.pressKeys).not.toHaveBeenCalled();
	});

	it("a screen that no longer shows a menu sends nothing, and the page closes", async () => {
		const store = storeWith(a({ terminal_id: "T1" }));
		const d = deps(store, "⏺ Thinking…");
		expect(await answerPage("T1", colourQ, d).slots()[1]!.press!()).toBe("close");
		expect(d.pressKeys).not.toHaveBeenCalled();
	});

	it("a different question on screen than the page shows sends nothing and redraws", async () => {
		const store = storeWith(a({ terminal_id: "T1" }));
		const d = deps(store, SIZE);
		const page = answerPage("T1", colourQ, d);
		expect(await page.slots()[1]!.press!()).toBe("stay");
		expect(d.pressKeys).not.toHaveBeenCalled();
		const slots = page.slots();
		expect(texts(slots[0]!.face)).toEqual(["api", "Size"]);
		expect(slots.slice(1, 3).map((s) => texts(s!.face))).toEqual([["1", "Small"], ["2", "Large"]]);
		expect(slots[3]).toBeNull();
	});

	it("a re-read after the answer that shows a new question redraws the page with it", async () => {
		const store = storeWith(a({ terminal_id: "T1" }));
		const d = deps(store, COLOUR, SIZE);
		const page = answerPage("T1", colourQ, d);
		expect(await page.slots()[1]!.press!()).toBe("stay");
		expect(d.pressKeys).toHaveBeenCalledExactlyOnceWith("T1", "1");
		expect(texts(page.slots()[0]!.face)).toEqual(["api", "Size"]);
		expect(texts(page.slots()[2]!.face)).toEqual(["2", "Large"]);
		// The next press answers the new question.
		d.pressKeys.mockImplementation(async () => setStatus(store, { agent_status: "done", blocked_kind: null }));
		expect(await page.slots()[2]!.press!()).toBe("ok");
		expect(d.pressKeys).toHaveBeenLastCalledWith("T1", "2");
	});

	it("the same menu still on screen after the answer closes with OK rather than offering it again", async () => {
		const store = storeWith(a({ terminal_id: "T1" }));
		const d = deps(store, COLOUR, COLOUR);
		expect(await answerPage("T1", colourQ, d).slots()[1]!.press!()).toBe("ok");
		expect(d.pressKeys).toHaveBeenCalledTimes(1);
	});

	it("a re-read after the answer that fails closes with OK", async () => {
		const store = storeWith(a({ terminal_id: "T1" }));
		const d = deps(store, COLOUR);
		d.readScreen.mockResolvedValueOnce(COLOUR).mockRejectedValueOnce(new Error("gone"));
		expect(await answerPage("T1", colourQ, d).slots()[1]!.press!()).toBe("ok");
	});

	it("a send that fails alerts and restores the options", async () => {
		const store = storeWith(a({ terminal_id: "T1" }));
		const d = deps(store, COLOUR);
		d.pressKeys.mockRejectedValueOnce(new Error("no terminal"));
		const page = answerPage("T1", colourQ, d);
		const before = page.slots();
		expect(await page.slots()[1]!.press!()).toBe("alert");
		const after = page.slots();
		for (const i of [1, 2, 3]) {
			expect(after[i]!.face).toBe(before[i]!.face);
			expect(after[i]!.press).toBeTypeOf("function");
		}
	});

	it("while the answer is sent, the pressed key says Sending and the other options are blank", async () => {
		const store = storeWith(a({ terminal_id: "T1" }));
		let release: () => void = () => {};
		const d = deps(store, COLOUR);
		d.pressKeys.mockImplementation(() => new Promise<void>((r) => (release = r)));
		const page = answerPage("T1", colourQ, d);
		const pressed = page.slots()[2]!.press!();
		const slots = page.slots();
		expect(faceState(slots[0]!.face)).toBe("info");
		expect(slots[1]).toEqual({ face: BLANK });
		expect(slots[2]!.face).toContain("Sending");
		expect(slots[2]!.press).toBeUndefined();
		expect(slots[3]).toEqual({ face: BLANK });
		await vi.waitFor(() => expect(d.pressKeys).toHaveBeenCalled());
		setStatus(store, { agent_status: "working", blocked_kind: null });
		release();
		expect(await pressed).toBe("ok");
	});

	it("keeps the agent's label on the info key after it goes", () => {
		const store = storeWith(a({ terminal_id: "T1" }));
		const page = answerPage("T1", colourQ, deps(store));
		page.slots();
		store.applySnapshot({ agents: [], tabs: [], workspaces: [], focused_pane_id: null });
		expect(texts(page.slots()[0]!.face)).toEqual(["api", "Colour"]);
	});

	it("in a PageController, a closing answer press closes the page", async () => {
		const store = storeWith(a({ terminal_id: "T1" }));
		const d = deps(store, COLOUR);
		d.pressKeys.mockImplementation(async () => setStatus(store, { agent_status: "working", blocked_kind: null }));
		const pages = new PageController();
		pages.open(answerPage("T1", colourQ, d));
		pages.render();
		expect(await pages.pressSlot(1)).toBe("ok");
		expect(pages.current()).toBeNull();
	});

	it("in a PageController, a stale page closes without sending", async () => {
		const store = storeWith(a({ terminal_id: "T1" }));
		const d = deps(store, COLOUR);
		const pages = new PageController();
		pages.open(answerPage("T1", colourQ, d));
		pages.render();
		setStatus(store, { agent_status: "idle", blocked_kind: null });
		expect(await pages.pressSlot(1)).toBe("close");
		expect(pages.current()).toBeNull();
		expect(d.pressKeys).not.toHaveBeenCalled();
	});
});
