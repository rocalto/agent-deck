import { describe, expect, it } from "vitest";
import { DEFAULT_FLOW_COMMANDS, isEligible, parseCommandList, SentLog } from "../src/core/flow-commands";
import type { AgentView } from "../src/core/types";

function agent(p: Partial<AgentView>): AgentView {
	return { terminalId: "T1", paneId: "w1:p1", kind: "claude", status: "idle", label: "api", enteredAt: 1, seen: false, plan: null, context: null, advisory: false, cwd: null, project: null, since: null, focused: false, blockedKind: null, ...p };
}

describe("DEFAULT_FLOW_COMMANDS", () => {
	it("is the nine skill commands in order", () => {
		expect(DEFAULT_FLOW_COMMANDS).toEqual([
			{ label: "grill", command: "/mattpocock-skills:grill-with-docs" },
			{ label: "spec", command: "/mattpocock-skills:to-spec" },
			{ label: "tickets", command: "/mattpocock-skills:to-tickets" },
			{ label: "implement", command: "/mattpocock-skills:implement" },
			{ label: "tdd", command: "/mattpocock-skills:tdd" },
			{ label: "review", command: "/mattpocock-skills:code-review" },
			{ label: "pr", command: "/mattpocock-skills:pr" },
			{ label: "handoff", command: "/mattpocock-skills:handoff" },
			{ label: "retro", command: "/mattpocock-skills:retro" },
		]);
	});
});

describe("parseCommandList", () => {
	it("reads one trimmed command per line and skips blank lines", () => {
		expect(parseCommandList("ship = /pr\n\n  review=/mattpocock-skills:code-review  ")).toEqual([
			{ label: "ship", command: "/pr" },
			{ label: "review", command: "/mattpocock-skills:code-review" },
		]);
	});

	it("keeps everything after the first = in the command", () => {
		expect(parseCommandList("go = /run a=b")).toEqual([{ label: "go", command: "/run a=b" }]);
	});

	it("gives the defaults when no line is valid", () => {
		for (const text of ["", null, undefined, "nonsense", "= /x\nlabel ="]) {
			expect(parseCommandList(text)).toEqual([...DEFAULT_FLOW_COMMANDS]);
		}
	});
});

describe("isEligible", () => {
	it("is true for a Claude agent that is idle or done", () => {
		expect(isEligible(agent({ status: "idle" }))).toBe(true);
		expect(isEligible(agent({ status: "done" }))).toBe(true);
	});

	it("is false for a Claude agent that is working, blocked or unknown", () => {
		for (const status of ["working", "blocked", "unknown"] as const) expect(isEligible(agent({ status }))).toBe(false);
	});

	it("is false for an idle agent that is not Claude", () => {
		expect(isEligible(agent({ kind: "codex", status: "idle" }))).toBe(false);
	});
});

describe("SentLog", () => {
	const commands = DEFAULT_FLOW_COMMANDS;
	const tickets = commands.findIndex((c) => c.label === "tickets");

	it("gives the command after the last one sent", () => {
		const log = new SentLog();
		log.record("T1", "/mattpocock-skills:to-spec");
		expect(log.nextIndex("T1", commands)).toBe(tickets);
	});

	it("gives null after the last command in the list", () => {
		const log = new SentLog();
		log.record("T1", "/mattpocock-skills:retro");
		expect(log.nextIndex("T1", commands)).toBeNull();
	});

	it("gives null for a terminal with nothing sent", () => {
		expect(new SentLog().nextIndex("T9", commands)).toBeNull();
	});

	it("gives null when the command sent is not in the list", () => {
		const log = new SentLog();
		log.record("T1", "/somewhere-else");
		expect(log.nextIndex("T1", commands)).toBeNull();
	});

	it("forget drops what was sent", () => {
		const log = new SentLog();
		log.record("T1", "/mattpocock-skills:to-spec");
		log.forget("T1");
		expect(log.nextIndex("T1", commands)).toBeNull();
	});

	it("retain forgets every terminal not named", () => {
		const log = new SentLog();
		log.record("T1", "/mattpocock-skills:to-spec");
		log.record("T2", "/mattpocock-skills:to-spec");
		log.retain(["T2", "T3"]);
		expect(log.nextIndex("T1", commands)).toBeNull();
		expect(log.nextIndex("T2", commands)).toBe(tickets);
	});
});
