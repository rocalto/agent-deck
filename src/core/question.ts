/** One entry of Claude Code's question menu: the digit that picks it, its label and the indented line(s) under it. */
export interface QuestionOption {
	n: number;
	label: string;
	description: string | null;
}

/** The live question menu on an agent's screen. No options: there is a menu, but the deck cannot answer it with one key. */
export interface Question {
	/** The question's tab in the header row, or null when there is none or the row holds several questions. */
	header: string | null;
	options: QuestionOption[];
}

const FOOTER = "Enter to select";
const OPTION = /^\s*(?:❯\s*)?(\d+)\.\s+(.+)$/;
const HEADER_MARK = /[☐☒✔]/;
/** Entries Claude Code appends to every question; they need the keyboard. */
const KEYBOARD_ONLY = new Set(["Type something.", "Chat about this"]);
/** A checkbox at the start of an option's label marks a multi-select menu. */
const CHECKBOX = /^(?:\[[ ✔✓xX]?\]|[☐☒✔✓])/;
const MULTI_FOOTER = /space|toggle/i;
const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]/g;
/** How far above option 1 the header row may sit (question text and blank lines in between). */
const HEADER_REACH = 12;

/**
 * The question menu at the bottom of `screen` (the text of `herdr-core read <t>`), or null when there is none.
 * Only the menu ending at the last "Enter to select" footer counts, and only when nothing but blank lines follows it:
 * older menus in the history above are ignored. Never guesses: an unexpected layout gives null.
 */
export function parseQuestion(screen: string): Question | null {
	const lines = screen.replace(ANSI, "").split(/\r?\n/);
	// The last line that is not blank or a border. A named session draws "──── Name ─" under the menu.
	let end = lines.length - 1;
	while (end >= 0 && isTrailing(lines[end])) end--;
	if (end < 0) return null;
	// A multi-question menu ends on "Review your answers" with Submit/Cancel and no footer.
	if (!lines[end].includes(FOOTER)) return OPTION.test(lines[end]) ? parseReview(lines, end) : null;
	const footer = end;

	// Scan back from the footer to option 1, stopping at the header row or an older footer.
	let first = -1;
	for (let i = footer - 1; i >= 0; i--) {
		const line = lines[i];
		if (line.includes(FOOTER) || isHeader(line)) break;
		const m = OPTION.exec(line);
		if (m && Number(m[1]) === 1) {
			first = i;
			break;
		}
	}
	if (first < 0) return null;

	const options: QuestionOption[] = [];
	for (const line of lines.slice(first, footer)) {
		const m = OPTION.exec(line);
		if (m) {
			options.push({ n: Number(m[1]), label: m[2].trim(), description: null });
			continue;
		}
		const body = line.trim();
		const last = options[options.length - 1];
		// An indented line under an option is its description; separators and blank lines are not.
		if (!body || /^[─━-]+$/.test(body) || !/^\s/.test(line)) continue;
		last.description = last.description === null ? body : `${last.description} ${body}`;
	}
	if (options.some((o, i) => o.n !== i + 1)) return null;

	const header = headerAbove(lines, first);
	if (MULTI_FOOTER.test(lines[footer]) || options.some((o) => CHECKBOX.test(o.label))) return { header, options: [] };
	return { header, options: options.filter((o) => o.n <= 9 && !KEYBOARD_ONLY.has(o.label)) };
}

/** Blank, or a box border line, possibly carrying the session name ("──── Sample ─"). */
function isTrailing(line: string): boolean {
	const body = line.trim();
	return !body || /^[─━]/.test(body);
}

const REVIEW = "Review your answers";

/** The review step of a multi-question menu: options run up to `last`, under a "Review your answers" heading. */
function parseReview(lines: string[], last: number): Question | null {
	const options: QuestionOption[] = [];
	let i = last;
	for (; i >= 0; i--) {
		const m = OPTION.exec(lines[i]);
		if (!m) break;
		options.unshift({ n: Number(m[1]), label: m[2].trim(), description: null });
	}
	if (options.length === 0 || options.some((o, k) => o.n !== k + 1)) return null;
	for (let j = i; j >= Math.max(0, i - HEADER_REACH * 2); j--) {
		if (isHeader(lines[j]) || lines[j].includes(FOOTER)) return null;
		if (lines[j].trim() === REVIEW) return { header: "Submit", options: options.filter((o) => o.n <= 9) };
	}
	return null;
}

function isHeader(line: string): boolean {
	return HEADER_MARK.test(line) && !OPTION.test(line);
}

/** The header row's single question name, looked for a few lines above option 1. */
function headerAbove(lines: string[], first: number): string | null {
	for (let i = first - 1; i >= Math.max(0, first - HEADER_REACH); i--) {
		const line = lines[i];
		if (line.includes(FOOTER) || OPTION.test(line)) return null;
		if (!isHeader(line)) continue;
		const items = line
			.split(HEADER_MARK)
			.slice(1)
			.map((s) => s.replace(/[←→]/g, "").trim())
			.filter(Boolean);
		return items.length === 1 ? items[0] : null;
	}
	return null;
}
