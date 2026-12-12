import streamDeck from "@elgato/streamdeck";
import { FlowAction } from "./actions/flow";
import { Animator, needsAnimation } from "./actions/animator";
import { NextAction } from "./actions/next";
import { SLOT_COUNT, SlotAction } from "./actions/slot";
import { SwarmAction } from "./actions/swarm";
import { TileAction } from "./actions/tile";
import { SentLog } from "./core/flow-commands";
import { PageController } from "./core/pages";
import { AgentStore } from "./core/store";
import { configuredProvider } from "./providers";
import type { AgentProvider } from "./providers/provider";
import { bindControls } from "./providers/controls";

streamDeck.logger.setLevel("info");

const store = new AgentStore();
const pages = new PageController();
const sent = new SentLog();
let provider: AgentProvider;
try {
	provider = configuredProvider()(store);
} catch {
	streamDeck.logger.error("Check ~/.config/agent-deck/provider.json and restart Agent Deck.");
	throw new Error("Cannot start Agent Deck with invalid provider settings");
}
const controls = bindControls(provider, store, pages, sent);
const next = new NextAction(store, pages, controls.agent);
const slot = new SlotAction(store, pages, controls.agent);
const flow = new FlowAction(controls.flow);
const swarm = new SwarmAction(controls.swarm);
const tile = new TileAction(controls.agent);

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

streamDeck.connect().then(() => provider.start());

function stopAll(): void {
	provider.stop();
}
for (const signal of ["SIGTERM", "SIGINT"] as const) {
	process.on(signal, () => {
		stopAll();
		process.exit(0);
	});
}
process.on("exit", stopAll);
