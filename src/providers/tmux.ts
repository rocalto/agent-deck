import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import type { AgentStore, SnapshotInput } from "../core/store";
import type { AgentStatus } from "../core/types";
import type { AgentProvider } from "./provider";

const run = promisify(execFile);
const bins = ["/opt/homebrew/bin/tmux", "/usr/local/bin/tmux", "/usr/bin/tmux"];
const format = "#{session_id} #{window_id} #{pane_id} #{window_active} #{pane_active} #{session_attached} #{@agent-deck}";
type Invoke = (args: string[]) => Promise<string>;

export function tmuxSnapshot(output: string, observedAt = Date.now()): SnapshotInput {
	const snapshot: SnapshotInput = { agents: [], tabs: [], workspaces: [], focused_pane_id: null };
	for (const line of output.split("\n")) {
		const match = /^(\$\d+) (@\d+) (%\d+) ([01]) ([01]) (\d+) (working|blocked|done|idle) ([^\x00-\x1f]{1,80})$/.exec(line);
		if (!match) continue;
		const [, session, window, pane, activeWindow, activePane, attached, status, name] = match;
		if (activeWindow === "1" && activePane === "1" && Number(attached)) snapshot.focused_pane_id = pane;
		snapshot.agents.push({
			terminal_id: pane, pane_id: pane, workspace_id: session, tab_id: window,
			name, agent: "tmux", agent_status: status as AgentStatus, state_change_seq: observedAt, cwd: null, plan: null,
		});
	}
	return snapshot;
}

export function tmuxProvider(store: AgentStore, session: string, invoke?: Invoke): AgentProvider {
	if (!/^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/.test(session)) throw new Error("Invalid tmux session name");
	const bin = bins.find(existsSync);
	const call = invoke ?? (async (args) => {
		if (!bin) throw new Error("tmux is not installed");
		return (await run(bin, args, { timeout: 2500 })).stdout;
	});
	const read = async () => tmuxSnapshot(await call(["list-panes", "-s", "-t", "=" + session, "-F", format]));
	let timer: NodeJS.Timeout | undefined;
	let generation = 0;
	async function refresh() {
		const current = ++generation;
		try {
			const data = await read();
			if (generation !== current) return;
			store.applySnapshot(data);
			store.online = true;
		} catch (error) {
			if (generation === current) store.online = false;
			throw error;
		}
	}
	function poll() {
		void refresh().catch(() => { /* The offline face stays up until the next successful poll. */ });
	}
	return {
		start() {
			if (timer) return;
			timer = setInterval(poll, 3000);
			poll();
		},
		stop() {
			clearInterval(timer);
			timer = undefined;
			generation++;
			store.online = false;
		},
		refresh,
		async focus(id) {
			const agent = (await read()).agents.find(a => a.pane_id === id);
			if (!store.online || !agent) throw new Error("Tagged pane no longer available");
			await call(["select-window", "-t", agent.workspace_id + ":" + agent.tab_id, ";", "select-pane", "-t", agent.pane_id]);
			await refresh();
		},
	};
}
