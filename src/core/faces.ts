import { isWaiting } from "./attention";
import type { AgentView, PlanProgress } from "./types";

export const COLORS = {
	blocked: "#BC3245",
	done: "#F5A524",
	working: "#64BAFF",
	idle: "#A1ACBE",
	ok: "#30A46C",
	off: "#4A4F58",
	dark: "#111318",
	panel: "#1C1F26",
	empty: "#000000",
	advisory: "#6E56CF",
	option: "#2A3350",
	gaugeLow: "#8E8EA0",
	gaugeHigh: "#FFFFFF",
	selected: "#2F4FA8",
	confirm: "#1F7A4D",
} as const;

/** From this context percent the gauge turns white. */
const GAUGE_HIGH_AT = 60;

const FONT = "-apple-system, Helvetica, Arial, sans-serif";
/** Frames per animation cycle: 10 fps → one spin / one pulse per second. */
const CYCLE = 10;

function esc(s: string): string {
	return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Extra markers on the root element, written only when the mark is drawn. */
interface FaceMarks {
	plan?: number;
	context?: number;
}

function svg(state: string, bg: string, body: string, marks: FaceMarks = {}): string {
	const plan = marks.plan === undefined ? "" : ` data-plan="${marks.plan}"`;
	const context = marks.context === undefined ? "" : ` data-context="${marks.context}"`;
	return `<svg xmlns="http://www.w3.org/2000/svg" data-state="${state}"${plan}${context} width="144" height="144" viewBox="0 0 144 144"><rect width="144" height="144" fill="${bg}"/>${body}</svg>`;
}

/** Two decimals at most, so pixel sizes stay readable in the markup. */
function px(n: number): number {
	return Math.round(n * 100) / 100;
}

/** 8 px bar along the bottom edge, as wide as the share of plan steps done. */
function planBar(plan: PlanProgress | null): { body: string; marks: FaceMarks } {
	if (!plan) return { body: "", marks: {} };
	const share = Math.min(1, Math.max(0, plan.done / plan.total));
	return { body: `<rect x="0" y="136" width="${px(144 * share)}" height="8" fill="${COLORS.ok}"/>`, marks: { plan: Math.round(share * 100) } };
}

/** 8 px gauge up the right edge, as tall as the share of context in use. */
function contextGauge(context: number | null): { body: string; marks: FaceMarks } {
	if (context === null) return { body: "", marks: {} };
	const pct = Math.min(100, Math.max(0, context));
	const h = px((144 * pct) / 100);
	const color = pct >= GAUGE_HIGH_AT ? COLORS.gaugeHigh : COLORS.gaugeLow;
	return { body: `<rect x="136" y="${px(144 - h)}" width="8" height="${h}" fill="${color}"/>`, marks: { context: pct } };
}

function text(s: string, y: number, size: number, color: string, weight = 600, opacity = 1, x = 72, anchor: "start" | "middle" | "end" = "middle"): string {
	return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${color}" fill-opacity="${opacity}" text-anchor="${anchor}">${esc(s)}</text>`;
}

/** How long ago, in the largest whole unit: "3m", "2h", "4d"; null under a minute or when unknown. */
export function elapsed(since: number | null, now: number): string | null {
	if (since === null) return null;
	const min = Math.floor((now - since) / 60_000);
	if (min < 1) return null;
	if (min < 60) return `${min}m`;
	const h = Math.floor(min / 60);
	return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

/** Read the face's state marker (used by tests and debugging). */
export function faceState(face: string): string {
	return /data-state="([^"]+)"/.exec(face)?.[1] ?? "";
}

const SEGMENTER = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** User-perceived characters, so a cut never splits an emoji or surrogate pair. */
function graphemes(s: string): string[] {
	return Array.from(SEGMENTER.segment(s), (g) => g.segment);
}

/** Split a label into at most `lines` lines of `perLine` characters, ending in "…" when truncated. */
export function fitLabel(label: string, perLine = 9, lines = 1): string[] {
	const out: string[][] = [];
	let rest = graphemes(label.trim());
	while (rest.length && out.length < lines) {
		out.push(rest.slice(0, perLine));
		rest = rest.slice(perLine);
	}
	if (rest.length && out.length) out[out.length - 1] = [...out[out.length - 1].slice(0, perLine - 1), "…"];
	return out.map((line) => line.join(""));
}

/** 0.2 … 0.9, one breath per cycle. */
function pulse(frame: number): number {
	return Math.round((0.55 + 0.35 * Math.sin((2 * Math.PI * frame) / CYCLE)) * 100) / 100;
}

const OFFLINE = svg(
	"offline",
	"#0B0C0F",
	`<circle cx="72" cy="72" r="26" fill="none" stroke="${COLORS.off}" stroke-width="6"/><line x1="53.6" y1="53.6" x2="90.4" y2="90.4" stroke="${COLORS.off}" stroke-width="6" stroke-linecap="round"/>`,
);

/** What a blocked agent waits on, drawn inside its pulsing ring. */
function blockedGlyph(kind: string | null): string {
	if (kind === "permission") {
		// A padlock: the agent wants permission to act.
		return `<path d="M60 56 V48 A12 12 0 0 1 84 48 V56" fill="none" stroke="#FFFFFF" stroke-width="7" stroke-linecap="round"/><rect x="50" y="55" width="44" height="31" rx="6" fill="#FFFFFF"/>`;
	}
	return text(kind === "question" ? "?" : "!", 80, 56, "#FFFFFF", 900);
}

// Icons centred at (72, 60); slotFace scales and places them above the name.
const ICON = {
	blocked: (frame: number, a?: AgentView) =>
		`<circle cx="72" cy="60" r="38" fill="none" stroke="#FFFFFF" stroke-width="6" stroke-opacity="${pulse(frame)}"/>` + blockedGlyph(a?.blockedKind ?? null),
	done: () => `<path d="M50 60 L66 76 L96 44" fill="none" stroke="${COLORS.dark}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`,
	working: (frame: number) => {
		const angle = ((frame % CYCLE) * 360) / CYCLE;
		const c = 2 * Math.PI * 32;
		return (
			`<circle cx="72" cy="60" r="32" fill="none" stroke="${COLORS.working}" stroke-opacity="0.2" stroke-width="9"/>` +
			`<circle cx="72" cy="60" r="32" fill="none" stroke="${COLORS.working}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(c * 0.28).toFixed(1)} ${c.toFixed(1)}" transform="rotate(${angle - 90} 72 60)"/>`
		);
	},
	idle: () => `<circle cx="72" cy="60" r="10" fill="${COLORS.idle}"/>`,
	// One line forking into two: the work will not fit, so split it.
	advisory: () => `<path d="M72 92 V64 M72 64 L50 32 M72 64 L94 32" fill="none" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`,
	unknown: () => text("?", 78, 50, COLORS.idle, 700),
};

type SlotState = keyof typeof ICON;

function slotState(a: AgentView): SlotState {
	if (a.status === "blocked") return "blocked";
	if (a.advisory) return "advisory";
	if (a.status === "done") return a.seen ? "idle" : "done";
	if (a.status === "working" || a.status === "idle" || a.status === "unknown") return a.status;
	return "unknown";
}

const SLOT_STYLE: Record<SlotState, { bg: string; name: string; timed: boolean }> = {
	blocked: { bg: COLORS.blocked, name: "#FFFFFF", timed: true },
	done: { bg: COLORS.done, name: COLORS.dark, timed: true },
	working: { bg: COLORS.dark, name: "#E4E7EC", timed: false },
	idle: { bg: COLORS.dark, name: "#8A8F98", timed: false },
	unknown: { bg: COLORS.dark, name: "#8A8F98", timed: false },
	advisory: { bg: COLORS.advisory, name: "#FFFFFF", timed: true },
};

/** White frame on the agent the provider has selected; inset so it clears the key's rounded corners. */
const FOCUS_FRAME = `<rect x="5" y="5" width="134" height="134" rx="16" fill="none" stroke="#FFFFFF" stroke-width="5"/>`;

/**
 * An agent's key, sized for the 72 px keys of a 15-key deck: a top line with the agent kind (left) and how long
 * it has waited on you (right), its state icon, then its name on one or two lines.
 */
export function slotFace(agent: AgentView | undefined, overflow: number, online: boolean, frame = 0, now = Date.now()): string {
	if (!online) return OFFLINE;
	if (overflow > 0) return svg("overflow", COLORS.panel, text(`+${overflow}`, 76, 52, "#FFFFFF", 800) + text("More", 116, 24, "#FFFFFF"));
	if (!agent) return svg("empty", COLORS.empty, "");
	const state = slotState(agent);
	const style = SLOT_STYLE[state];
	const kind = agent.kind && agent.kind !== "claude" ? text(fitLabel(agent.kind, 6)[0] ?? "", 30, 20, style.name, 700, 0.8, 14, "start") : "";
	const waited = style.timed ? elapsed(agent.since, now) : null;
	const time = waited ? text(waited, 30, 22, style.name, 800, 1, 130, "end") : "";
	const lines = wrapWords(agent.label, 9, 2);
	const twoLines = lines.length === 2;
	const name = twoLines
		? text(lines[0], 104, 22, style.name, 700) + text(lines[1], 127, 22, style.name, 700)
		: text(lines[0] ?? "", 124, 25, style.name, 700);
	// The icon shrinks a little so a top line and a two-line name both clear it.
	const top = kind || time;
	const scale = twoLines ? (top ? 0.66 : 0.72) : top ? 0.82 : 0.86;
	const cy = twoLines ? (top ? 59 : 52) : top ? 68 : 62;
	const icon = `<g transform="translate(72 ${cy}) scale(${scale}) translate(-72 -60)">${ICON[state](frame, agent)}</g>`;
	const plan = planBar(agent.plan);
	const gauge = contextGauge(agent.context);
	const focus = agent.focused ? FOCUS_FRAME : "";
	return svg(state, style.bg, focus + kind + time + icon + name + plan.body + gauge.body, { ...plan.marks, ...gauge.marks });
}

/** What the Next key reports: the most urgent kind of waiting agent and how many there are. */
function waitingSummary(agents: AgentView[]): { state: "blocked" | "advisory" | "done" | "clear"; count: number; bg: string; fg: string } {
	const blocked = agents.filter((a) => a.status === "blocked").length;
	if (blocked) return { state: "blocked", count: blocked, bg: COLORS.blocked, fg: "#FFFFFF" };
	const advisory = agents.filter((a) => a.advisory).length;
	if (advisory) return { state: "advisory", count: advisory, bg: COLORS.advisory, fg: "#FFFFFF" };
	const done = agents.filter((a) => isWaiting(a) && a.status === "done").length;
	if (done) return { state: "done", count: done, bg: COLORS.done, fg: COLORS.dark };
	return { state: "clear", count: 0, bg: COLORS.dark, fg: "#FFFFFF" };
}

function blockedRing(frame: number): string {
	return `<circle cx="72" cy="72" r="58" fill="none" stroke="#FFFFFF" stroke-width="6" stroke-opacity="${pulse(frame)}"/>`;
}

export function nextFace(agents: AgentView[], online: boolean, frame = 0): string {
	if (!online) return OFFLINE;
	const w = waitingSummary(agents);
	if (w.state === "clear") return svg("clear", COLORS.dark, `<circle cx="72" cy="72" r="12" fill="${COLORS.ok}"/>`);
	const ring = w.state === "blocked" ? blockedRing(frame) : "";
	const label = { blocked: "Blocked", advisory: "Context", done: "Done" }[w.state];
	return svg(w.state, w.bg, ring + text(String(w.count), 81, w.count > 99 ? 40 : 58, w.fg, 800) + text(label, 108, 20, w.fg, 700));
}

/** The Back key while a page is open: a left arrow over "Back", coloured and counted like the Next key. */
export function backFace(agents: AgentView[], online: boolean, frame = 0): string {
	if (!online) return OFFLINE;
	const w = waitingSummary(agents);
	const ring = w.state === "blocked" ? blockedRing(frame) : "";
	const arrow = `<path d="M90 42 H54 M70 26 L54 42 L70 58" fill="none" stroke="${w.fg}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`;
	const count = w.count ? text(String(w.count), 122, 30, w.fg, 800) : "";
	return svg(w.state, w.bg, ring + arrow + text("Back", 90, 24, w.fg, 700) + count);
}

/** An agent's details on a page: its name, context use and plan bar. */
export function infoFace(label: string, context: number | null, plan: PlanProgress | null): string {
	const name = text(fitLabel(label)[0] ?? "", 40, 22, "#C9CDD6");
	const pct = context === null ? "" : text(`${Math.round(context)}%`, 96, 40, "#FFFFFF", 800);
	const bar = planBar(plan);
	return svg("info", COLORS.panel, name + pct + bar.body, bar.marks);
}

/** Break a label between words into at most `lines` lines of `perLine` characters, the last ending in "…" when cut; a word too long for a line falls back to `fitLabel`'s cut. */
function wrapWords(label: string, perLine: number, lines: number): string[] {
	const out: string[] = [];
	if (!label.trim()) return out;
	for (const word of label.trim().split(/\s+/)) {
		const len = graphemes(word).length;
		if (len > perLine) return fitLabel(label, perLine, lines);
		const last = out[out.length - 1];
		if (last !== undefined && graphemes(last).length + 1 + len <= perLine) out[out.length - 1] = `${last} ${word}`;
		else out.push(word);
	}
	if (out.length <= lines) return out;
	// Too many lines: keep the first ones, the last ending in "…".
	const kept = out.slice(0, lines);
	kept[lines - 1] = `${graphemes(kept[lines - 1]).slice(0, perLine - 1).join("")}…`;
	return kept;
}

/** A choice on a page, its label wrapped to two lines. */
export function optionFace(label: string): string {
	const lines = wrapWords(label, 9, 2);
	const ys = lines.length === 2 ? [66, 94] : [80];
	return svg("option", COLORS.option, lines.map((line, i) => text(line, ys[i], 22, "#FFFFFF", 700)).join(""));
}

/** An unused key on a page. */
export const BLANK = svg("blank", COLORS.empty, "");

/** Label lines centred on `y`, broken between words like `optionFace`. */
function wrappedText(label: string, y: number, color: string, perLine = 9, size = 22): string {
	const lines = wrapWords(label, perLine, 2);
	const ys = lines.length === 2 ? [y - 14, y + 14] : [y];
	return lines.map((line, i) => text(line, ys[i], size, color, 700)).join("");
}

/** An answer to an agent's question: the digit that picks it, large, over its label. */
export function answerFace(n: number, label: string): string {
	return svg("answer", COLORS.option, text(String(n), 56, 48, "#FFFFFF", 800) + wrappedText(label, 100, "#FFFFFF", 10, 20));
}

/** The agent a question page answers, over the question's header when it has one. */
export function questionInfoFace(label: string, header: string | null): string {
	const name = text(fitLabel(label)[0] ?? "", header === null ? 80 : 44, 22, "#C9CDD6");
	return svg("info", COLORS.panel, name + (header === null ? "" : wrappedText(header, 96, "#FFFFFF", 10, 20)));
}

/** A stroked icon path in the key's foreground. */
function stroke(d: string, color: string, width = 8): string {
	return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

const CHECK = "M52 44 L66 58 L92 30";
const RIGHT_ARROW = "M54 112 H90 M76 98 L90 112 L76 126";

/** The bottom-row key that opens the Flow menu: a paper plane over "Flow". */
export function flowKeyFace(online: boolean, ready = true): string {
	if (!online) return OFFLINE;
	const plane = stroke("M38 56 L104 30 L86 90 L68 68 Z M68 68 L104 30", "#FFFFFF", 6);
	const body = plane + text("Flow", 122, 24, "#FFFFFF", 700);
	return svg("flow-key", COLORS.panel, ready ? body : `<g opacity="0.45">${body}</g>`);
}

/** The bottom-row key that starts a swarm's triage: three linked nodes over "Swarm". */
export function swarmKeyFace(online: boolean, project?: string | null): string {
	if (!online) return OFFLINE;
	const nodes = stroke("M44 82 L72 38 L100 82 Z", "#FFFFFF", 5) + [[44, 82], [72, 38], [100, 82]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="#FFFFFF"/>`).join("");
	const label = project?.split("/").pop();
	const caption = label ? text(fitLabel(label, 9)[0], 23, 18, "#B8C8EB") : "";
	const body = caption + nodes + text("Swarm", 122, 24, "#FFFFFF", 700);
	return svg("swarm-key", COLORS.panel, project === null ? `<g opacity="0.45">${body}</g>` : body);
}

const TILE_NAMES = { plan: "Plan", waiting: "Waiting", working: "Working" } as const;

/** A bottom-row tile: an icon, a count and a label, or a dash without plan data. */
export function tileFace(kind: keyof typeof TILE_NAMES, value: string | null, online: boolean): string {
	if (!online) return OFFLINE;
	const name = text(TILE_NAMES[kind], 40, 22, "#C9CDD6");
	if (value === null) return svg("tile-empty", COLORS.panel, name + text("–", 100, 44, "#FFFFFF", 700, 0.3));
	const accent = kind === "plan" ? "#61DCA5" : kind === "waiting" ? "#FFBC64" : COLORS.working;
	const ink = value === "0" ? COLORS.idle : accent;
	const icon = {
		plan: "M47 30 L53 36 L63 24 M74 30 H98 M47 50 L53 56 L63 44 M74 50 H98",
		waiting: "M50 20 H94 M50 60 H94 M55 20 Q55 34 72 40 Q89 46 89 60 M89 20 Q89 34 72 40 Q55 46 55 60",
		working: "M43 26 L57 40 L43 54 M65 54 H96",
	}[kind];
	return svg("tile", COLORS.panel, stroke(icon, ink, 5) + text(fitLabel(value, 6)[0] ?? "", 102, 40, ink, 800) + text(TILE_NAMES[kind], 130, 22, "#FFFFFF", 700));
}

/** An agent to pick in the Flow menu: ticked on blue when selected, its normal face dimmed when it cannot be picked. */
export function agentOptionFace(agent: AgentView, selected: boolean, dimmed: boolean): string {
	if (selected) return svg("option-selected", COLORS.selected, stroke(CHECK, "#FFFFFF") + wrappedText(agent.label, 104, "#FFFFFF"));
	// The agent's own key, without its outer element, drawn inside this one.
	const inner = slotFace(agent, 0, true).replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
	if (dimmed) return svg("option-dimmed", COLORS.empty, `<g opacity="0.35">${inner}</g>`);
	return svg("option-agent", COLORS.empty, inner);
}

/** A command in the Flow menu; the one to send next has a white border. */
export function commandFace(label: string, highlighted: boolean): string {
	const border = highlighted ? `<rect x="4" y="4" width="136" height="136" rx="10" fill="none" stroke="#FFFFFF" stroke-width="6"/>` : "";
	return svg(highlighted ? "command-next" : "command", COLORS.option, border + wrappedText(label, 80, "#FFFFFF"));
}

/** The Flow key while the menu is open: what is chosen, with an arrow when a press moves on, or green with a check to confirm. */
export function summaryFace(label: string, mode: "info" | "continue" | "confirm"): string {
	if (mode === "confirm") return svg("summary-confirm", COLORS.confirm, stroke(CHECK, "#FFFFFF") + wrappedText(label, 104, "#FFFFFF", 10, 20));
	if (mode === "continue") return svg("summary-continue", COLORS.panel, wrappedText(label, 52, "#FFFFFF", 10, 20) + stroke(RIGHT_ARROW, "#FFFFFF"));
	return svg("summary-info", COLORS.panel, wrappedText(label, 80, "#FFFFFF", 10, 20));
}

/** An agent the command goes to, on the blocked red when the send to it failed. */
export function targetFace(label: string, failed: boolean): string {
	return svg(failed ? "target-failed" : "target", failed ? COLORS.blocked : COLORS.panel, wrappedText(label, 80, "#FFFFFF"));
}

/** The ninth slot when a list runs over: shows the next page. */
export const MORE = svg("more", COLORS.panel, text("more", 64, 24, "#FFFFFF", 700) + stroke(RIGHT_ARROW, "#FFFFFF"));
