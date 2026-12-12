import { describe, expect, it } from "vitest";
import { BLANK, COLORS, MORE, agentOptionFace, answerFace, backFace, commandFace, elapsed, faceState, fitLabel, flowKeyFace, infoFace, nextFace, optionFace, questionInfoFace, slotFace, summaryFace, swarmKeyFace, targetFace, tileFace } from "../src/core/faces";
import { svgDataUrl } from "../src/actions/render";
import type { AgentView } from "../src/core/types";

function agent(p: Partial<AgentView>): AgentView {
	return { terminalId: "t", paneId: "t1", kind: "claude", status: "idle", label: "api", enteredAt: 0, seen: false, plan: null, context: null, advisory: false, cwd: null, project: null, since: null, focused: false, blockedKind: null, ...p };
}

describe("slot faces", () => {
	it("slot states map to icons", () => {
		const blocked = slotFace(agent({ status: "blocked" }), 0, true);
		expect(faceState(blocked)).toBe("blocked");
		expect(blocked).toContain("#BC3245");
		expect(blocked).toContain(">!<");
		const done = slotFace(agent({ status: "done" }), 0, true);
		expect(faceState(done)).toBe("done");
		expect(done).toContain("#F5A524");
		expect(faceState(slotFace(agent({ status: "done", seen: true }), 0, true))).toBe("idle");
		const working = slotFace(agent({ status: "working" }), 0, true);
		expect(faceState(working)).toBe("working");
		expect(working).toContain("#64BAFF");
		expect(faceState(slotFace(agent({ status: "unknown" }), 0, true))).toBe("unknown");
		expect(faceState(slotFace(undefined, 0, true))).toBe("empty");
	});

	it("a blocked key shows what it waits on", () => {
		expect(slotFace(agent({ status: "blocked", blockedKind: "question" }), 0, true)).toContain(">?<");
		const permission = slotFace(agent({ status: "blocked", blockedKind: "permission" }), 0, true);
		expect(permission).not.toContain(">!<");
		expect(permission).toContain("<rect x=\"50\" y=\"55\"");
		expect(slotFace(agent({ status: "blocked", blockedKind: null }), 0, true)).toContain(">!<");
	});

	it("keys waiting on you show how long; working and idle keys do not", () => {
		const now = 10_000_000;
		const since = now - 4 * 60_000;
		for (const p of [{ status: "blocked" }, { status: "done" }, { status: "working", advisory: true }] as const) {
			expect(slotFace(agent({ ...p, since }), 0, true, 0, now)).toContain(">4m<");
		}
		expect(slotFace(agent({ status: "working", since }), 0, true, 0, now)).not.toContain(">4m<");
		expect(slotFace(agent({ status: "idle", since }), 0, true, 0, now)).not.toContain(">4m<");
		expect(slotFace(agent({ status: "blocked", since: null }), 0, true, 0, now)).not.toMatch(/>\d+[mhd]</);
	});

	it("elapsed rounds down to the largest whole unit", () => {
		expect(elapsed(null, 0)).toBeNull();
		expect(elapsed(0, 59_999)).toBeNull();
		expect(elapsed(0, 60_000)).toBe("1m");
		expect(elapsed(0, 59 * 60_000)).toBe("59m");
		expect(elapsed(0, 125 * 60_000)).toBe("2h");
		expect(elapsed(0, 49 * 3_600_000)).toBe("2d");
	});

	it("frames the agent on screen", () => {
		expect(slotFace(agent({ focused: true }), 0, true)).toContain('rx="16"');
		expect(slotFace(agent({ focused: false }), 0, true)).not.toContain('rx="16"');
	});

	it("wraps a long name onto two lines instead of cutting it", () => {
		const face = slotFace(agent({ label: "payments refactor" }), 0, true);
		expect(face).toContain(">payments<");
		expect(face).toContain(">refactor<");
	});

	it("no claude tag but other kinds tagged", () => {
		expect(slotFace(agent({ kind: "claude" }), 0, true)).not.toContain("claude");
		expect(slotFace(agent({ kind: "codex" }), 0, true)).toContain("codex");
	});

	it("working spinner rotates between frames; idle is static", () => {
		expect(slotFace(agent({ status: "working" }), 0, true, 0)).not.toBe(slotFace(agent({ status: "working" }), 0, true, 3));
		expect(slotFace(agent({ status: "idle" }), 0, true, 0)).toBe(slotFace(agent({ status: "idle" }), 0, true, 3));
	});

	it("blocked pulses between frames", () => {
		expect(slotFace(agent({ status: "blocked" }), 0, true, 0)).not.toBe(slotFace(agent({ status: "blocked" }), 0, true, 3));
	});

	it("long names fit one line with ellipsis", () => {
		const lines = fitLabel("really-long-agent-name");
		expect(lines).toHaveLength(1);
		expect(lines[0].length).toBeLessThanOrEqual(9);
		expect(lines[0].endsWith("…")).toBe(true);
	});

	it("overflow shows +3", () => {
		const svg = slotFace(undefined, 3, true);
		expect(faceState(svg)).toBe("overflow");
		expect(svg).toContain("+3");
	});

	it("labels are XML-escaped", () => {
		expect(slotFace(agent({ label: "a<b&c" }), 0, true)).toContain("a&lt;b&amp;c");
	});
});

describe("next face", () => {
	it("red count when blocked, amber count when only done, green dot when clear", () => {
		const red = nextFace([agent({ status: "blocked" }), agent({ status: "blocked" }), agent({ status: "done" })], true);
		expect(faceState(red)).toBe("blocked");
		expect(red).toContain("#BC3245");
		expect(red).toContain(">2<");
		expect(red).toContain(">Blocked<");
		const amber = nextFace([agent({ status: "done" }), agent({ status: "working" })], true);
		expect(faceState(amber)).toBe("done");
		expect(amber).toContain(">1<");
		const clear = nextFace([agent({ status: "working" })], true);
		expect(faceState(clear)).toBe("clear");
		expect(clear).toContain("#30A46C");
		expect(clear).not.toContain("all clear");
		expect(clear).not.toContain("<text");
	});

	it("blocked next key pulses", () => {
		const list = [agent({ status: "blocked" })];
		expect(nextFace(list, true, 0)).not.toBe(nextFace(list, true, 3));
	});
});

describe("offline", () => {
	it("offline faces use the icon, not the word", () => {
		for (const svg of [slotFace(agent({ status: "working" }), 0, false), nextFace([agent({ status: "blocked" })], false), flowKeyFace(false)]) {
			expect(faceState(svg)).toBe("offline");
			expect(svg).not.toContain(">offline<");
		}
	});
});

describe("emoji-safe labels", () => {
	const encodes = (face: string) => expect(() => svgDataUrl(face)).not.toThrow();

	it("slot label with an emoji straddling the cut encodes without throwing", () => {
		const face = slotFace(agent({ label: "abcdefgh🚀" }), 0, true);
		encodes(face);
		expect(face).toContain(">abcdefgh🚀<");
	});

	it("truncation keeps an emoji whole before the ellipsis", () => {
		expect(fitLabel("abcdefg🚀xyz")).toEqual(["abcdefg🚀…"]);
		const face = slotFace(agent({ label: "abcdefg🚀xyz" }), 0, true);
		encodes(face);
	});
});

const attr = (face: string, name: string) => new RegExp(`<svg[^>]* data-${name}="([^"]+)"`).exec(face)?.[1];

describe("plan bar and context gauge", () => {
	it("plan bar along the bottom edge, width by progress", () => {
		const face = slotFace(agent({ status: "working", plan: { done: 1, total: 3 } }), 0, true);
		expect(attr(face, "plan")).toBe("33");
		expect(face).toContain(`<rect x="0" y="136" width="48" height="8" fill="${COLORS.ok}"/>`);
	});

	it("no plan bar or data-plan when plan is null", () => {
		const face = slotFace(agent({ status: "working" }), 0, true);
		expect(attr(face, "plan")).toBeUndefined();
		expect(face).not.toContain('y="136"');
	});

	it("context gauge up the right edge, height by percent", () => {
		const face = slotFace(agent({ status: "idle", context: 50 }), 0, true);
		expect(attr(face, "context")).toBe("50");
		expect(face).toContain('<rect x="136" y="72" width="8" height="72" fill="#8E8EA0"/>');
	});

	it("no gauge or data-context when context is null", () => {
		const face = slotFace(agent({ status: "idle" }), 0, true);
		expect(attr(face, "context")).toBeUndefined();
		expect(face).not.toContain('x="136"');
	});

	it("gauge is grey at 59 and white from 60", () => {
		expect(slotFace(agent({ context: 59 }), 0, true)).toContain('width="8" height="84.96" fill="#8E8EA0"');
		expect(slotFace(agent({ context: 60 }), 0, true)).toContain('width="8" height="86.4" fill="#FFFFFF"');
	});

	it("drawn on any agent key, including blocked and done", () => {
		for (const status of ["blocked", "done"] as const) {
			const face = slotFace(agent({ status, plan: { done: 2, total: 2 }, context: 10 }), 0, true);
			expect(attr(face, "plan")).toBe("100");
			expect(attr(face, "context")).toBe("10");
		}
	});
});

describe("advisory key", () => {
	it("violet with its name, wins over the working face", () => {
		const face = slotFace(agent({ status: "working", advisory: true, label: "api" }), 0, true);
		expect(COLORS.advisory).toBe("#6E56CF");
		expect(faceState(face)).toBe("advisory");
		expect(face).toContain('fill="#6E56CF"');
		expect(face).toContain(">api<");
		expect(face).not.toContain(COLORS.working);
	});

	it("does not animate", () => {
		const a = agent({ status: "working", advisory: true });
		expect(slotFace(a, 0, true, 0)).toBe(slotFace(a, 0, true, 3));
	});

	it("blocked still wins over advisory", () => {
		expect(faceState(slotFace(agent({ status: "blocked", advisory: true }), 0, true))).toBe("blocked");
	});
});

describe("next face with advisory", () => {
	it("blocked count wins over advisory", () => {
		const face = nextFace([agent({ status: "blocked" }), agent({ advisory: true }), agent({ advisory: true })], true);
		expect(faceState(face)).toBe("blocked");
		expect(face).toContain(">1<");
	});

	it("violet with the advisory count when none blocked", () => {
		const face = nextFace([agent({ advisory: true, status: "working" }), agent({ advisory: true }), agent({ status: "done" })], true);
		expect(faceState(face)).toBe("advisory");
		expect(face).toContain(COLORS.advisory);
		expect(face).toContain(">2<");
	});
});

describe("back face", () => {
	it("arrow over Back with the Next key's background and count", () => {
		const blocked = backFace([agent({ status: "blocked" })], true);
		expect(faceState(blocked)).toBe("blocked");
		expect(blocked).toContain(COLORS.blocked);
		expect(blocked).toContain(">Back<");
		expect(blocked).toContain(">1<");
		const advisory = backFace([agent({ advisory: true }), agent({ advisory: true })], true);
		expect(faceState(advisory)).toBe("advisory");
		expect(advisory).toContain(">2<");
		const done = backFace([agent({ status: "done" })], true);
		expect(faceState(done)).toBe("done");
		expect(done).toContain(">1<");
		const clear = backFace([agent({ status: "working" })], true);
		expect(faceState(clear)).toBe("clear");
		expect(clear).toContain(">Back<");
	});

	it("offline uses the offline face", () => {
		expect(faceState(backFace([], false))).toBe("offline");
	});
});

describe("info face", () => {
	it("name, context percent and plan bar", () => {
		const face = infoFace("api", 84, { done: 1, total: 2 });
		expect(face).toContain(">api<");
		expect(face).toContain(">84%<");
		expect(attr(face, "plan")).toBe("50");
		expect(face).toContain('width="72" height="8"');
	});

	it("no percent or bar when unknown", () => {
		const face = infoFace("api", null, null);
		expect(face).toContain(">api<");
		expect(face).not.toContain("%<");
		expect(attr(face, "plan")).toBeUndefined();
	});
});

describe("answer faces", () => {
	const lines = (face: string) => [...face.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);

	it("an answer shows its number large over its label", () => {
		const face = answerFace(1, "Approve as is");
		expect(faceState(face)).toBe("answer");
		expect(face).toContain('fill="#2A3350"');
		expect(lines(face)).toEqual(["1", "Approve as", "is"]);
		expect(face).toMatch(/font-size="48"[^>]*>1</);
	});

	it("an answer label is cut to two lines", () => {
		expect(lines(answerFace(3, "Split into two separate tickets"))).toEqual(["3", "Split into", "two…"]);
	});

	it("the question info shows the agent and the question header", () => {
		const face = questionInfoFace("api", "#17 split");
		expect(faceState(face)).toBe("info");
		expect(lines(face)).toEqual(["api", "#17 split"]);
	});

	it("the question info without a header shows the agent only", () => {
		expect(lines(questionInfoFace("api", null))).toEqual(["api"]);
	});

	it("escapes markup in labels", () => {
		expect(answerFace(2, "a < b")).toContain("&lt;");
		expect(questionInfoFace("api", "<x>")).toContain("&lt;x&gt;");
	});
});

describe("option and blank faces", () => {
	it("option face fits its label to two lines of nine", () => {
		const face = optionFace("continue-with-the-plan");
		expect(faceState(face)).toBe("option");
		expect(face).toContain('fill="#2A3350"');
		expect(face).toContain(">continue-<");
		expect(face).toContain(">with-the…<");
	});

	const optionLines = (face: string) => [...face.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);

	it("option face breaks a label on spaces", () => {
		expect(optionLines(optionFace("Keep going"))).toEqual(["Keep", "going"]);
	});

	it("option face keeps a short label on one line", () => {
		expect(optionLines(optionFace("Handoff"))).toEqual(["Handoff"]);
	});

	it("option face cuts a single word longer than a line", () => {
		expect(optionLines(optionFace("abcdefghijkl"))).toEqual(["abcdefghi", "jkl"]);
	});

	it("blank is black", () => {
		expect(faceState(BLANK)).toBe("blank");
		expect(BLANK).toContain('fill="#000000"');
	});
});

describe("flow menu and bottom row faces", () => {
	const lines = (face: string) => [...face.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);

	it("flow key: a send icon over Flow", () => {
		const face = flowKeyFace(true);
		expect(faceState(face)).toBe("flow-key");
		expect(face).toContain(">Flow<");
		expect(face).toContain("<path");
	});

	it("swarm key: Swarm at full strength under its icon", () => {
		const face = swarmKeyFace(true);
		expect(faceState(face)).toBe("swarm-key");
		expect(face).toMatch(/fill-opacity="1"[^>]*>Swarm</);
		expect(face).toContain("<path");
	});

	it("tile with a value shows the kind's name and the value", () => {
		const face = tileFace("plan", "3/8", true);
		expect(faceState(face)).toBe("tile");
		expect(face).toContain(">Plan<");
		expect(face).toContain(">3/8<");
		expect(tileFace("waiting", "12", true)).toContain(">Waiting<");
		expect(tileFace("working", "2", true)).toContain(">Working<");
	});

	it("tile without a value draws a dim dash", () => {
		const face = tileFace("working", null, true);
		expect(faceState(face)).toBe("tile-empty");
		expect(face).toContain(">Working<");
		expect(face).toMatch(/fill-opacity="0\.\d+"[^>]*>–</);
	});

	it("agent option: selected with a check on blue, dimmed at 35%, or plain", () => {
		const selected = agentOptionFace(agent({ label: "api" }), true, false);
		expect(faceState(selected)).toBe("option-selected");
		expect(selected).toContain('fill="#2F4FA8"');
		expect(selected).toContain(">api<");
		expect(selected).toContain("<path");
		const dimmed = agentOptionFace(agent({ label: "api", status: "working" }), false, true);
		expect(faceState(dimmed)).toBe("option-dimmed");
		expect(dimmed).toContain('opacity="0.35"');
		expect(dimmed).toContain(COLORS.working);
		expect(dimmed).toContain(">api<");
		const plain = agentOptionFace(agent({ label: "api" }), false, false);
		expect(faceState(plain)).toBe("option-agent");
		expect(plain).toContain(">api<");
		expect(plain).not.toContain('opacity="0.35"');
	});

	it("selected agent option wraps a long name on words", () => {
		expect(lines(agentOptionFace(agent({ label: "web frontend" }), true, false))).toEqual(["web", "frontend"]);
	});

	it("command: plain, or with a visible border when next", () => {
		const plain = commandFace("review", false);
		expect(faceState(plain)).toBe("command");
		expect(plain).toContain(">review<");
		expect(plain).not.toContain("stroke=");
		const next = commandFace("review", true);
		expect(faceState(next)).toBe("command-next");
		expect(next).toMatch(/<rect[^>]*fill="none"[^>]*stroke=/);
	});

	it("command wraps a long label on words like optionFace", () => {
		expect(lines(commandFace("write the spec", false))).toEqual(["write the", "spec"]);
		expect(lines(commandFace("abcdefghijkl", false))).toEqual(["abcdefghi", "jkl"]);
	});

	it("summary: info, continue with an arrow, confirm in green with a check", () => {
		const info = summaryFace("2 selected", "info");
		expect(faceState(info)).toBe("summary-info");
		expect(info).toContain(">2 selected<");
		expect(info).not.toContain("<path");
		const cont = summaryFace("2 selected", "continue");
		expect(faceState(cont)).toBe("summary-continue");
		expect(cont).toContain("<path");
		const confirm = summaryFace("Confirm", "confirm");
		expect(faceState(confirm)).toBe("summary-confirm");
		expect(confirm).toContain('fill="#1F7A4D"');
		expect(confirm).toContain(">Confirm<");
		expect(confirm).toContain("<path");
	});

	it("summary text is escaped and wrapped", () => {
		expect(summaryFace("→ a<b", "info")).toContain(">→ a&lt;b<");
		expect(lines(summaryFace("→ web front", "info"))).toEqual(["→ web", "front"]);
	});

	it("target: plain, or on the blocked red when failed", () => {
		const ok = targetFace("api", false);
		expect(faceState(ok)).toBe("target");
		expect(ok).toContain(">api<");
		const failed = targetFace("api", true);
		expect(faceState(failed)).toBe("target-failed");
		expect(failed).toContain(`fill="${COLORS.blocked}"`);
		expect(lines(targetFace("web frontend", false))).toEqual(["web", "frontend"]);
	});

	it("more: the word and a right arrow", () => {
		expect(faceState(MORE)).toBe("more");
		expect(MORE).toContain(">more<");
		expect(MORE).toContain("<path");
	});

	it("faces that take online draw the offline face when offline", () => {
		for (const face of [flowKeyFace(false), swarmKeyFace(false), tileFace("plan", "1/2", false), tileFace("plan", null, false)]) {
			expect(faceState(face)).toBe("offline");
		}
	});
});

it("shows the Swarm destination and dims unavailable actions", () => {
	const face = swarmKeyFace(true, "/private/path/a&b");
	expect(face).toContain(">a&amp;b<");
	expect(face).not.toContain("private");
	expect(swarmKeyFace(true, null)).toContain('opacity="0.45"');
	expect(flowKeyFace(true, false)).toContain('opacity="0.45"');
	expect(faceState(flowKeyFace(false, false))).toBe("offline");
});
