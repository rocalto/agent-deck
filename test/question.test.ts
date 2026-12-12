import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseQuestion } from "../src/core/question";

/** The single-select screen recorded in the spec (Claude Code 2.1.334), with some history above it. */
const COLOUR = [
	"> ask me to pick a colour",
	"",
	"⏺ User answered Claude's questions:",
	"",
	"────────────────────────────────────────",
	" ☐ Colour",
	"",
	"Pick a colour.",
	"",
	"❯ 1. Red",
	"     Choose red",
	"  2. Green",
	"     Choose green",
	"  3. Blue",
	"     Choose blue",
	"  4. Type something.",
	"────────────────────────────────────────",
	"  5. Chat about this",
	"",
	"Enter to select · ↑/↓ to navigate · Esc to cancel",
	"",
].join("\n");

/** A decision question whose options carry no descriptions. */
const DECISION = [
	"⏺ The plan is ready for review.",
	"",
	" ☐ #17 split",
	"",
	"How should I proceed with ticket #17?",
	"",
	"❯ 1. Approve as is",
	"  2. Split into two tickets",
	"  3. Drop it",
	"  4. Type something.",
	"────────────────────────────",
	"  5. Chat about this",
	"",
	"Enter to select · ↑/↓ to navigate · Esc to cancel",
].join("\n");

const MULTI_SELECT = [
	" ☐ Toppings",
	"",
	"Which toppings?",
	"",
	"❯ 1. [ ] Cheese",
	"  2. [✔] Ham",
	"  3. [ ] Olives",
	"  4. [ ] Type something",
	"     Submit",
	"────────────────────────────",
	"  5. Chat about this",
	"",
	"Enter to select · Space to toggle · ↑/↓ to navigate · Esc to cancel",
].join("\n");

const TRUST = [
	"────────────────────────────────────────",
	" Accessing workspace:",
	"",
	" /home/user/proj",
	"",
	" Quick safety check: Is this a project you created or one you trust?",
	"",
	" ❯ 1. Yes, I trust this folder",
	"   2. No, exit",
	"",
	" Enter to confirm · Esc to cancel",
].join("\n");

const TOOL_PERMISSION = [
	"⏺ Bash(rm -rf build)",
	"",
	" Do you want to proceed?",
	" ❯ 1. Yes",
	"   2. Yes, and don't ask again for rm commands in /home/user/proj",
	"   3. No, and tell Claude what to do differently (esc)",
].join("\n");

describe("parseQuestion", () => {
	it("reads the options of the spec's colour question, without Type something and Chat about this", () => {
		expect(parseQuestion(COLOUR)).toEqual({
			header: "Colour",
			options: [
				{ n: 1, label: "Red", description: "Choose red" },
				{ n: 2, label: "Green", description: "Choose green" },
				{ n: 3, label: "Blue", description: "Choose blue" },
			],
		});
	});

	it("reads options without descriptions", () => {
		expect(parseQuestion(DECISION)).toEqual({
			header: "#17 split",
			options: [
				{ n: 1, label: "Approve as is", description: null },
				{ n: 2, label: "Split into two tickets", description: null },
				{ n: 3, label: "Drop it", description: null },
			],
		});
	});

	it("tolerates CRLF line ends and ANSI colour codes", () => {
		const coloured = COLOUR.replace("❯ 1. Red", "\u001b[36m❯ 1. Red\u001b[39m").replace(/\n/g, "\r\n");
		expect(parseQuestion(coloured)?.options.map((o) => o.label)).toEqual(["Red", "Green", "Blue"]);
	});

	it("takes the live menu at the bottom, not an older one in the history", () => {
		const screen = `${DECISION}\n\n⏺ Approved. Next question:\n\n${COLOUR}`;
		expect(parseQuestion(screen)?.header).toBe("Colour");
		expect(parseQuestion(screen)?.options.map((o) => o.label)).toEqual(["Red", "Green", "Blue"]);
	});

	it("does not pull an older menu's options into a live menu that has no header line", () => {
		const headerless = COLOUR.replace(" ☐ Colour\n", "");
		const screen = `${DECISION}\n\n${headerless}`;
		expect(parseQuestion(screen)).toEqual({
			header: null,
			options: [
				{ n: 1, label: "Red", description: "Choose red" },
				{ n: 2, label: "Green", description: "Choose green" },
				{ n: 3, label: "Blue", description: "Choose blue" },
			],
		});
	});

	it("gives no options for a multi-select menu", () => {
		expect(parseQuestion(MULTI_SELECT)?.options).toEqual([]);
	});

	it("gives no options when only the footer says it is multi-select", () => {
		const footerOnly = DECISION.replace("Enter to select ·", "Enter to select · Space to toggle ·");
		expect(parseQuestion(footerOnly)?.options).toEqual([]);
	});

	it("gives no options when the option lines carry ballot boxes", () => {
		const boxes = DECISION.replace("1. Approve", "1. ☐ Approve").replace("2. Split", "2. ☒ Split");
		expect(parseQuestion(boxes)?.options).toEqual([]);
	});

	it("gives nothing for the folder trust prompt", () => {
		expect(parseQuestion(TRUST)?.options ?? []).toEqual([]);
	});

	it("gives nothing for a tool permission prompt", () => {
		expect(parseQuestion(TOOL_PERMISSION)?.options ?? []).toEqual([]);
	});

	it("gives nothing for a permission prompt below an older answered question", () => {
		expect(parseQuestion(`${COLOUR}\n⏺ Red it is.\n\n${TOOL_PERMISSION}`)?.options ?? []).toEqual([]);
	});

	it("is null for a screen with no menu", () => {
		expect(parseQuestion("")).toBeNull();
		expect(parseQuestion("> hello\n⏺ Hi there.\n")).toBeNull();
	});

	it("is null when a footer has no numbered options above it", () => {
		expect(parseQuestion(" ☐ Colour\n\nPick a colour.\n\nEnter to select · Esc to cancel")).toBeNull();
	});

	it("is null when the numbers are not 1, 2, 3… in order", () => {
		const gap = DECISION.replace("  2. Split into two tickets", "  7. Split into two tickets");
		expect(parseQuestion(gap)).toBeNull();
	});

	it("drops Type something and Chat about this by label, wherever they sit", () => {
		const moved = ["❯ 1. Type something.", "  2. Yes", "  3. Chat about this", "  4. No", "", "Enter to select · Esc to cancel"].join("\n");
		expect(parseQuestion(moved)?.options).toEqual([
			{ n: 2, label: "Yes", description: null },
			{ n: 4, label: "No", description: null },
		]);
	});

	it("keeps an option whose label only resembles the extra entries", () => {
		const similar = ["❯ 1. Type something else", "  2. Chat about this later", "", "Enter to select · Esc to cancel"].join("\n");
		expect(parseQuestion(similar)?.options.map((o) => o.label)).toEqual(["Type something else", "Chat about this later"]);
	});

	it("keeps options 1–9 only", () => {
		const many = [...Array.from({ length: 11 }, (_, i) => `  ${i + 1}. Option ${i + 1}`), "", "Enter to select · Esc to cancel"].join("\n");
		const options = parseQuestion(many)!.options;
		expect(options.map((o) => o.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
	});

	it("joins a description that wraps onto two lines", () => {
		const wrapped = ["❯ 1. Red", "     A warm colour that", "     stands out", "  2. Blue", "", "Enter to select · Esc to cancel"].join("\n");
		expect(parseQuestion(wrapped)?.options[0]).toEqual({ n: 1, label: "Red", description: "A warm colour that stands out" });
	});

	it("has no header when the tab row holds several questions", () => {
		const multi = COLOUR.replace(" ☐ Colour", "←  ☒ Colour  ☐ Size  ✔ Submit  →");
		const q = parseQuestion(multi)!;
		expect(q.header).toBeNull();
		expect(q.options.map((o) => o.label)).toEqual(["Red", "Green", "Blue"]);
	});
});

describe("parseQuestion on screens captured from herdr-core read (Claude Code 2.1.334)", () => {
	const screen = (name: string) => readFileSync(new URL(`./fixtures/screens/${name}`, import.meta.url), "utf8");

	it("reads the first question of a two-question menu", () => {
		expect(parseQuestion(screen("two-questions-first.txt"))).toEqual({
			header: null,
			options: [
				{ n: 1, label: "Red", description: "Red" },
				{ n: 2, label: "Green", description: "Green" },
				{ n: 3, label: "Blue", description: "Blue" },
			],
		});
	});

	it("reads the menu when a named session draws its border line under the footer", () => {
		expect(parseQuestion(screen("named-session.txt"))?.options.map((o) => o.label)).toEqual(["Red", "Green", "Blue"]);
	});

	it("reads the second question after the first is answered", () => {
		expect(parseQuestion(screen("two-questions-second.txt"))?.options.map((o) => o.label)).toEqual(["Small", "Large"]);
	});

	it("reads the footer-less review step as Submit / Cancel", () => {
		expect(parseQuestion(screen("two-questions-review.txt"))).toEqual({
			header: "Submit",
			options: [
				{ n: 1, label: "Submit answers", description: null },
				{ n: 2, label: "Cancel", description: null },
			],
		});
	});

	it("does not read a numbered list at the bottom without a footer or review heading", () => {
		expect(parseQuestion("Steps:\n  1. Build\n  2. Test\n")).toBeNull();
	});
});
