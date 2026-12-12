import { describe, expect, it, vi } from "vitest";
import { isWaiting } from "../src/core/attention";
import { AgentStore, type SnapshotInput } from "../src/core/store";

type A = SnapshotInput["agents"][number];
function a(p: Partial<A> & { pane_id: string; terminal_id: string }): A {
	return { agent: "claude", name: null, agent_status: "idle", state_change_seq: 1, cwd: "/x/proj", tab_id: "w1:t1", workspace_id: "w1", plan: null, ...p };
}
function snap(agents: A[], focused: string | null = null): SnapshotInput {
	return { agents, tabs: [{ tab_id: "w1:t1", label: "1" }], workspaces: [{ workspace_id: "w1", label: "~" }], focused_pane_id: focused };
}

describe("AgentStore", () => {
	it("snapshot seeds agents with labels and focus", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", name: "api" }), a({ pane_id: "w1:p2", terminal_id: "T2" })], "w1:p2"));
		expect(s.agents().map((x) => x.label).sort()).toEqual(["api", "proj"]);
		expect(s.focusedPaneId()).toBe("w1:p2");
		expect(s.byPane("w1:p1")?.terminalId).toBe("T1");
	});

	it("status change to blocked makes agent waiting with a newer enteredAt than existing waiters", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "blocked", state_change_seq: 10 }), a({ pane_id: "w1:p2", terminal_id: "T2" })]));
		s.applyStatus("w1:p2", "blocked");
		const p1 = s.byPane("w1:p1")!;
		const p2 = s.byPane("w1:p2")!;
		expect(isWaiting(p2)).toBe(true);
		expect(p2.enteredAt).toBeGreaterThan(p1.enteredAt);
	});

	it("focus on a done agent marks it seen", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "done" })]));
		expect(isWaiting(s.byPane("w1:p1")!)).toBe(true);
		s.applyFocus("w1:p1");
		expect(isWaiting(s.byPane("w1:p1")!)).toBe(false);
	});

	it("focus on a blocked agent does not clear it", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "blocked" })]));
		s.applyFocus("w1:p1");
		expect(isWaiting(s.byPane("w1:p1")!)).toBe(true);
	});

	it("status change to done on the focused pane is seen", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "working" })], "w1:p1"));
		s.applyStatus("w1:p1", "done");
		expect(isWaiting(s.byPane("w1:p1")!)).toBe(false);
	});

	it("status change to done on an unfocused pane is unseen", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "working" }), a({ pane_id: "w1:p2", terminal_id: "T2" })], "w1:p2"));
		s.applyStatus("w1:p1", "done");
		expect(isWaiting(s.byPane("w1:p1")!)).toBe(true);
	});

	it("status change to blocked on the focused pane still waits", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "working" })], "w1:p1"));
		s.applyStatus("w1:p1", "blocked");
		expect(isWaiting(s.byPane("w1:p1")!)).toBe(true);
	});

	it("keeps the blocked kind from the snapshot while blocked", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "blocked", blocked_kind: "question" }), a({ pane_id: "w1:p2", terminal_id: "T2" })]));
		expect(s.byTerminalId("T1")!.blockedKind).toBe("question");
		expect(s.byTerminalId("T2")!.blockedKind).toBeNull();
	});

	it("drops the blocked kind once the agent is no longer blocked", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "working", blocked_kind: "question" })]));
		expect(s.byTerminalId("T1")!.blockedKind).toBeNull();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "blocked", blocked_kind: "question" })]));
		s.applyStatus("w1:p1", "working");
		expect(s.byTerminalId("T1")!.blockedKind).toBeNull();
	});

	it("a change of blocked kind alone notifies listeners", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "blocked", blocked_kind: "permission" })]));
		const fn = vi.fn();
		s.onChange(fn);
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "blocked", blocked_kind: "question" })]));
		expect(fn).toHaveBeenCalled();
	});

	it("snapshot where the focused pane became done is seen", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "working" })], "w1:p1"));
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "done" })], "w1:p1"));
		expect(isWaiting(s.byPane("w1:p1")!)).toBe(false);
	});

	it("snapshot where an unfocused pane became done is unseen", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "working" }), a({ pane_id: "w1:p2", terminal_id: "T2" })], "w1:p2"));
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "done" }), a({ pane_id: "w1:p2", terminal_id: "T2" })], "w1:p2"));
		expect(isWaiting(s.byPane("w1:p1")!)).toBe(true);
	});

	it("snapshot where the focused pane became blocked still waits", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "working" })], "w1:p1"));
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "blocked" })], "w1:p1"));
		expect(isWaiting(s.byPane("w1:p1")!)).toBe(true);
	});

	it("re-entering done after being seen is unseen again", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "done" })]));
		s.markSeen("w1:p1");
		s.applyStatus("w1:p1", "working");
		s.applyStatus("w1:p1", "done");
		expect(s.byPane("w1:p1")!.seen).toBe(false);
	});

	it("snapshot after pane move keeps seen state by terminal_id", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "done" })]));
		s.markSeen("w1:p1");
		s.applySnapshot(snap([a({ pane_id: "w2:p1", terminal_id: "T1", agent_status: "done", workspace_id: "w2" })]));
		expect(s.byPane("w1:p1")).toBeUndefined();
		expect(s.byPane("w2:p1")!.seen).toBe(true);
	});

	it("agent missing from new snapshot is removed", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1" }), a({ pane_id: "w1:p2", terminal_id: "T2" })]));
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1" })]));
		expect(s.agents()).toHaveLength(1);
		expect(s.byPane("w1:p2")).toBeUndefined();
	});

	it("drops a finished plan when the agent starts working again, until the plan changes", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "t1", terminal_id: "t1", agent_status: "done", plan: { done: 5, total: 5 } })]));
		expect(s.byTerminalId("t1")!.plan).toEqual({ done: 5, total: 5 });
		s.applySnapshot(snap([a({ pane_id: "t1", terminal_id: "t1", agent_status: "working", plan: { done: 5, total: 5 } })]));
		expect(s.byTerminalId("t1")!.plan).toBeNull();
		s.applySnapshot(snap([a({ pane_id: "t1", terminal_id: "t1", agent_status: "working", plan: { done: 0, total: 4 } })]));
		expect(s.byTerminalId("t1")!.plan).toEqual({ done: 0, total: 4 });
	});

	it("keeps a partial plan across turns", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "t1", terminal_id: "t1", agent_status: "blocked", plan: { done: 2, total: 5 } })]));
		s.applySnapshot(snap([a({ pane_id: "t1", terminal_id: "t1", agent_status: "working", plan: { done: 2, total: 5 } })]));
		expect(s.byTerminalId("t1")!.plan).toEqual({ done: 2, total: 5 });
	});

	describe("since and focused", () => {
		it("takes a believable start time from the source and keeps it while the status holds", () => {
			let now = 1_000_000_000_000;
			const s = new AgentStore(() => now);
			s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "blocked", status_since_ms: now - 60_000 })]));
			expect(s.byPane("w1:p1")?.since).toBe(now - 60_000);
			now += 5_000;
			s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "blocked", status_since_ms: now })]));
			expect(s.byPane("w1:p1")?.since).toBe(now - 65_000);
		});

		it("ignores a missing, future or very old source start time", () => {
			const now = 1_000_000_000_000;
			const s = new AgentStore(() => now);
			s.applySnapshot(
				snap([
					a({ pane_id: "w1:p1", terminal_id: "T1" }),
					a({ pane_id: "w1:p2", terminal_id: "T2", status_since_ms: now + 1 }),
					a({ pane_id: "w1:p3", terminal_id: "T3", status_since_ms: 42 }),
				]),
			);
			expect(s.agents().map((x) => x.since)).toEqual([null, null, null]);
		});

		it("restarts the clock on a status change", () => {
			let now = 1_000_000_000_000;
			const s = new AgentStore(() => now);
			s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "working" })]));
			now += 90_000;
			s.applyStatus("w1:p1", "blocked");
			expect(s.byPane("w1:p1")?.since).toBe(now);
			now += 1_000;
			s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "done" })]));
			expect(s.byPane("w1:p1")?.since).toBe(now);
		});

		it("marks only the focused agent, following focus changes", () => {
			const s = new AgentStore();
			s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1" }), a({ pane_id: "w1:p2", terminal_id: "T2" })], "w1:p1"));
			expect(s.agents().map((x) => [x.paneId, x.focused])).toEqual([["w1:p1", true], ["w1:p2", false]]);
			s.applyFocus("w1:p2");
			expect(s.agents().map((x) => [x.paneId, x.focused])).toEqual([["w1:p1", false], ["w1:p2", true]]);
		});
	});

	describe("advisory", () => {
		function working(p: Partial<A> = {}): AgentStore {
			const s = new AgentStore();
			s.applySnapshot(snap([a({ pane_id: "t1", terminal_id: "t1", agent_status: "working", ...p })]));
			return s;
		}
		const advisory = (s: AgentStore) => s.byTerminalId("t1")!.advisory;

		it("follows the lifecycle: show, snooze, final re-show, silence, re-arm after a context reset", () => {
			const s = working();
			s.applyContext("t1", 84);
			expect(s.byTerminalId("t1")!.context).toBe(84);
			expect(advisory(s)).toBe(true);
			s.keepGoing("t1");
			expect(advisory(s)).toBe(false);
			s.applyContext("t1", 93);
			expect(advisory(s)).toBe(true);
			s.keepGoing("t1");
			expect(advisory(s)).toBe(false);
			s.applyContext("t1", 99);
			expect(advisory(s)).toBe(false);
			s.applyContext("t1", 20);
			s.applyContext("t1", 85);
			expect(advisory(s)).toBe(true);
		});

		it("acting on an armed advisory silences it at once", () => {
			const s = working();
			s.applyContext("t1", 84);
			s.markActed("t1");
			expect(advisory(s)).toBe(false);
			s.applyContext("t1", 95);
			expect(advisory(s)).toBe(false);
		});

		it("follows status changes and keeps context across snapshots", () => {
			const s = working();
			s.applyContext("t1", 84);
			s.applySnapshot(snap([a({ pane_id: "t1", terminal_id: "t1", agent_status: "idle" })]));
			expect(s.byTerminalId("t1")!.context).toBe(84);
			expect(advisory(s)).toBe(false);
			s.applySnapshot(snap([a({ pane_id: "t1", terminal_id: "t1", agent_status: "working" })]));
			expect(advisory(s)).toBe(true);
		});

		it("recomputes when the thresholds change", () => {
			const s = working();
			s.applyContext("t1", 75);
			expect(advisory(s)).toBe(false);
			s.setThresholds({ splitAt: 70, planBelow: 70, finalAt: 92 });
			expect(advisory(s)).toBe(true);
		});

		it("never applies context to an agent that is not Claude", () => {
			const s = working({ agent: "codex" });
			s.applyContext("t1", 90);
			expect(s.byTerminalId("t1")!.context).toBeNull();
			expect(advisory(s)).toBe(false);
		});

		it("a terminal that leaves the snapshot loses its phase", () => {
			const s = working();
			s.applyContext("t1", 84);
			s.keepGoing("t1");
			s.applySnapshot(snap([]));
			s.applySnapshot(snap([a({ pane_id: "t1", terminal_id: "t1", agent_status: "working" })]));
			s.applyContext("t1", 84);
			expect(advisory(s)).toBe(true);
		});
	});

	describe("project", () => {
		it("carries each agent's cwd, with no project until one is applied", () => {
			const s = new AgentStore();
			s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1" })]));
			expect(s.byTerminalId("T1")!.cwd).toBe("/x/proj");
			expect(s.byTerminalId("T1")!.project).toBeNull();
		});

		it("applyProject sets the project on every agent with that cwd, now and in later snapshots", () => {
			const s = new AgentStore();
			s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1" }), a({ pane_id: "w1:p2", terminal_id: "T2" }), a({ pane_id: "w1:p3", terminal_id: "T3", cwd: "/y" })]));
			s.applyProject("/x/proj", "/x/proj");
			expect(s.byTerminalId("T1")!.project).toBe("/x/proj");
			expect(s.byTerminalId("T2")!.project).toBe("/x/proj");
			expect(s.byTerminalId("T3")!.project).toBeNull();
			s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1" }), a({ pane_id: "w1:p4", terminal_id: "T4" })]));
			expect(s.byTerminalId("T1")!.project).toBe("/x/proj");
			expect(s.byTerminalId("T4")!.project).toBe("/x/proj");
		});

		it("applyProject notifies listeners when it changes an agent", () => {
			const s = new AgentStore();
			s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1" })]));
			const fn = vi.fn();
			s.onChange(fn);
			s.applyProject("/x/proj", "/x/proj");
			expect(fn).toHaveBeenCalledTimes(1);
			s.applyProject("/x/proj", "/x/proj");
			expect(fn).toHaveBeenCalledTimes(1);
		});

		describe("focusedProject", () => {
			function twoProjects(): AgentStore {
				const s = new AgentStore();
				s.applySnapshot(
					snap([
						a({ pane_id: "w1:p1", terminal_id: "T1", cwd: "/x/a" }),
						a({ pane_id: "w1:p2", terminal_id: "T2", cwd: "/x/b" }),
						a({ pane_id: "w1:p3", terminal_id: "T3", cwd: "/tmp" }),
					]),
				);
				s.applyProject("/x/a", "/x/a");
				s.applyProject("/x/b", "/x/b");
				s.applyProject("/tmp", null);
				return s;
			}

			it("starts null", () => {
				expect(new AgentStore().focusedProject()).toBeNull();
			});

			it("follows focus onto an agent with a project", () => {
				const s = twoProjects();
				s.applyFocus("w1:p1");
				expect(s.focusedProject()).toBe("/x/a");
				s.applyFocus("w1:p2");
				expect(s.focusedProject()).toBe("/x/b");
			});

			it("takes the project once it is resolved for the focused agent", () => {
				const s = new AgentStore();
				s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1" })], "w1:p1"));
				expect(s.focusedProject()).toBeNull();
				s.applyProject("/x/proj", "/x/proj");
				expect(s.focusedProject()).toBe("/x/proj");
			});

			it("follows focus set by a snapshot", () => {
				const s = twoProjects();
				s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", cwd: "/x/a" }), a({ pane_id: "w1:p2", terminal_id: "T2", cwd: "/x/b" })], "w1:p2"));
				expect(s.focusedProject()).toBe("/x/b");
			});

			it("stays when focus moves to a pane that is not an agent", () => {
				const s = twoProjects();
				s.applyFocus("w1:p1");
				s.applyFocus("w1:shell");
				expect(s.focusedProject()).toBe("/x/a");
			});

			it("stays when focus moves to an agent whose project is null", () => {
				const s = twoProjects();
				s.applyFocus("w1:p1");
				s.applyFocus("w1:p3");
				expect(s.focusedProject()).toBe("/x/a");
			});

			it("stays when focus moves to null", () => {
				const s = twoProjects();
				s.applyFocus("w1:p1");
				s.applyFocus(null);
				expect(s.focusedProject()).toBe("/x/a");
			});
		});
	});

	it("onChange fires once per effective change and not for no-op status", () => {
		const s = new AgentStore();
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "working" })]));
		const fn = vi.fn();
		s.onChange(fn);
		s.applyStatus("w1:p1", "working");
		expect(fn).toHaveBeenCalledTimes(0);
		s.applyStatus("w1:p1", "blocked");
		expect(fn).toHaveBeenCalledTimes(1);
		s.applySnapshot(snap([a({ pane_id: "w1:p1", terminal_id: "T1", agent_status: "blocked" })]));
		expect(fn).toHaveBeenCalledTimes(1);
	});
});
