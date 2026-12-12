import streamDeck from "@elgato/streamdeck";
import { FlowAction } from "./actions/flow";
import { Animator, needsAnimation } from "./actions/animator";
import { NextAction } from "./actions/next";
import { SLOT_COUNT, SlotAction } from "./actions/slot";
import { SwarmAction } from "./actions/swarm";
import { TileAction } from "./actions/tile";
import { SentLog } from "./core/flow-commands";
import { PageController } from "./core/pages";
import { ProjectResolver } from "./core/project";
import { settleThenSend } from "./core/send";
import { AgentStore } from "./core/store";
import { HerdrCoreClient } from "./herdrcore/client";
import { focusAgent, foregroundPid, gitRoot, interruptAgent, openAgentSpace, pressKeys, promptAgent, readLayout, readScreen, spawnEvents } from "./herdrcore/commands";
import type { AnswerPageDeps } from "./pages/answer";
import type { SplitPageDeps } from "./pages/split";
import { claudeFiles, readFrom } from "./signals/files";
import { ProjectWatcher } from "./signals/projects";
import { SignalReader } from "./signals/reader";

streamDeck.logger.setLevel("info");

const store = new AgentStore();
const client = new HerdrCoreClient({ store, spawnEvents, readLayout });
const pages = new PageController();
const reader = new SignalReader({ store, foregroundPid, ...claudeFiles(), readFrom });
const projects = new ProjectWatcher(store, new ProjectResolver(gitRoot));
const sent = new SentLog();

const split: SplitPageDeps = {
	store,
	settleThenSend: (terminalId, text) =>
		settleThenSend(text, {
			interrupt: () => interruptAgent(terminalId),
			status: () => store.byTerminalId(terminalId)?.status,
			send: (t) => promptAgent(terminalId, t),
			sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
		}),
};

/** How long an answered agent gets to move on before its screen is read again. */
const ANSWER_SETTLE_MS = 800;

const answer: AnswerPageDeps = {
	store,
	readScreen,
	pressKeys,
	settle: () => new Promise((resolve) => setTimeout(resolve, ANSWER_SETTLE_MS)),
};

const next = new NextAction(store, pages, split, answer);
const slot = new SlotAction(store, pages, split, answer);
const flow = new FlowAction({ store, pages, refresh: () => client.refresh(), menu: { store, sent, send: promptAgent } });
const swarm = new SwarmAction({ store, pages, refresh: () => client.refresh(), openSpace: openAgentSpace });
const tile = new TileAction({ store, pages, focus: focusAgent });

streamDeck.actions.registerAction(next);
streamDeck.actions.registerAction(slot);
streamDeck.actions.registerAction(flow);
streamDeck.actions.registerAction(swarm);
streamDeck.actions.registerAction(tile);

const logError = (e: unknown) => streamDeck.logger.error(`render failed: ${e}`);

// Animation ticks redraw only spinning/pulsing keys.
const animator = new Animator((frame) => {
	Promise.all([next.render(frame, true), slot.render(frame, true)]).catch(logError);
});

function renderAll(): void {
	const frame = animator.frame;
	// Slots first: their render draws the open page, and the bottom-row keys draw from that same render.
	Promise.all([next.render(frame), slot.render(frame), flow.render(), swarm.render(), tile.render()]).catch(logError);
}

// Redraw on every store change too, so an open page's info key stays current.
store.onChange(() => {
	if (!store.online) pages.close();
	sent.retain(store.agents().map((a) => a.terminalId));
	renderAll();
	animator.setActive(needsAnimation(store.agents(), store.online, SLOT_COUNT));
});
pages.onChange(renderAll);

// Slot keys show how long an agent has waited on you; redraw them so a still key's time keeps up.
const WAIT_TIME_REDRAW_MS = 30_000;
setInterval(() => void slot.render(animator.frame).catch(logError), WAIT_TIME_REDRAW_MS);

streamDeck.connect().then(() => {
	client.start();
	reader.start();
	projects.start();
});

// End the herdr-core events child with the plugin, so restarts don't leave it orphaned.
function stopAll(): void {
	projects.stop();
	reader.stop();
	client.stop();
}
for (const signal of ["SIGTERM", "SIGINT"] as const) {
	process.on(signal, () => {
		stopAll();
		process.exit(0);
	});
}
process.on("exit", stopAll);
