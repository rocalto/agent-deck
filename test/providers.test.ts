import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { openFlowMenu, startSwarmTriage } from "../src/actions/bottom-key";
import { pressAgent } from "../src/actions/press-agent";
import { SentLog } from "../src/core/flow-commands";
import { PageController } from "../src/core/pages";
import { AgentStore } from "../src/core/store";
import { bindControls } from "../src/providers/controls";
import { selectProvider } from "../src/providers";
import { tmuxProvider, tmuxSnapshot } from "../src/providers/tmux";

const sample = "$0 @1 %2 1 1 1 working build\n$0 @2 %3 0 1 1 blocked api\n";

describe("provider selection", () => {
	it("rejects unknown providers and invalid tmux sessions", () => {
		expect(() => selectProvider({ provider: "other" })).toThrow();
		expect(() => selectProvider({ provider: "tmux" })).toThrow();
		expect(() => tmuxProvider(new AgentStore(), "bad:name")).toThrow();
	});

	it("exposes Claude controls only through Herdr", () => {
		const provider = selectProvider({ provider: "herdr" })(new AgentStore());
		expect(provider.flow).toBeDefined();
		expect(provider.openSpace).toBeDefined();
		expect(provider.questions).toBeDefined();
		expect(provider.settleThenSend).toBeDefined();
	});

	it("can use a provider's own send rules for non-Claude agents", async () => {
		const store = new AgentStore();
		store.applySnapshot(tmuxSnapshot(sample));
		store.online = true;
		const pages = new PageController();
		const send = vi.fn(async () => {});
		const provider = tmuxProvider(store, "deck", async () => sample);
		provider.flow = { canSend: a => a.label === "build", send };
		const controls = bindControls(provider, store, pages, new SentLog());
		await openFlowMenu(controls.flow, [{ label: "check", command: "check" }]);
		pages.render();
		await pages.pressSlot(0);
		expect(send).toHaveBeenCalledWith("%2", "check");
	});
});

describe("tmux", () => {
	it("includes only tagged panes and ignores detached focus", () => {
		const data = tmuxSnapshot(sample + "$0 @3 %4 0 1 1 \n$0 @4 %5 0 1 1 invalid tag");
		expect(data.agents.map(a => a.name)).toEqual(["build", "api"]);
		expect(data.focused_pane_id).toBe("%2");
		expect(tmuxSnapshot("$0 @1 %2 1 1 0 done build").focused_pane_id).toBeNull();
	});

	it("supports focus without enabling send, screen reads or space creation", async () => {
		const store = new AgentStore();
		const invoke = vi.fn(async (_args: string[]) => sample);
		const provider = tmuxProvider(store, "deck", invoke);
		await provider.refresh();
		const pages = new PageController();
		const controls = bindControls(provider, store, pages, new SentLog());
		expect(controls.agent.answer).toBeUndefined();
		expect(controls.agent.split).toBeUndefined();
		expect(await openFlowMenu(controls.flow, [])).toBe("none");
		expect(await startSwarmTriage(controls.swarm)).toBe("none");
		expect(invoke).toHaveBeenCalledTimes(1);
		expect(await pressAgent(store.byPane("%3")!, controls.agent)).toBe(true);
		expect(pages.current()).toBeNull();
		expect(invoke).toHaveBeenCalledWith(["select-window", "-t", "$0:@2", ";", "select-pane", "-t", "%3"]);
	});

	it("ignores a response after stop and recovers after a failed refresh", async () => {
		const store = new AgentStore();
		const provider = tmuxProvider(store, "deck", vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(sample));
		await expect(provider.refresh()).rejects.toThrow();
		expect(store.online).toBe(false);
		await provider.refresh();
		expect(store.online).toBe(true);
		const pending = provider.refresh();
		provider.stop();
		await pending;
		expect(store.online).toBe(false);
	});

	it.runIf(process.env.AGENT_DECK_TEST_TMUX === "1")("selects a tagged pane on an isolated tmux server", async () => {
		const socket = "agent-deck-" + randomUUID();
		const tmux = (...args: string[]) => execFileSync("tmux", ["-L", socket, "-f", "/dev/null", ...args], { encoding: "utf8" });
		tmux("new-session", "-d", "-s", "deck", "sleep 60");
		try {
			const id = tmux("new-window", "-d", "-P", "-F", "#{pane_id}", "-t", "deck", "sleep 60").trim();
			tmux("set-option", "-p", "-t", id, "@agent-deck", "blocked api");
			const store = new AgentStore();
			const provider = tmuxProvider(store, "deck", async args => tmux(...args));
			await provider.refresh();
			expect(store.agents().map(a => a.label)).toEqual(["api"]);
			await provider.focus(id);
			expect(tmux("display-message", "-p", "-t", "deck:", "#{pane_id}").trim()).toBe(id);
			tmux("set-option", "-pu", "-t", id, "@agent-deck");
			await expect(provider.focus(id)).rejects.toThrow("no longer available");
		} finally {
			tmux("kill-server");
		}
	});
});
