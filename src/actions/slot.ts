import { action, type DidReceiveSettingsEvent, type KeyDownEvent, SingletonAction, type WillAppearEvent, type WillDisappearEvent } from "@elgato/streamdeck";
import { BLANK, slotFace } from "../core/faces";
import type { PageController } from "../core/pages";
import type { AgentStore } from "../core/store";
import { overflowPage } from "../pages/project";
import { focusAgent } from "../herdrcore/commands";
import type { AnswerPageDeps } from "../pages/answer";
import type { SplitPageDeps } from "../pages/split";
import { animatesAgent } from "./animator";
import { pressAgent } from "./press-agent";
import { slotAssignment, svgDataUrl } from "./render";
import { SlotTargets } from "./slot-targets";

type SlotSettings = { slot?: number };

export const SLOT_COUNT = 9;

/** Keys 2–10: the Nth agent in attention order, or the open page's Nth key. Press jumps to the agent the key is showing. */
@action({ UUID: "dev.agentdeck.slot" })
export class SlotAction extends SingletonAction<SlotSettings> {
	private slots = new Map<string, number>();
	private targets = new SlotTargets();

	constructor(
		private readonly store: AgentStore,
		private readonly pages: PageController,
		private readonly split: SplitPageDeps,
		private readonly answer: AnswerPageDeps,
	) {
		super();
	}

	override async onWillAppear(ev: WillAppearEvent<SlotSettings>): Promise<void> {
		this.slots.set(ev.action.id, clampSlot(ev.payload.settings.slot));
		await this.render();
	}

	override onWillDisappear(ev: WillDisappearEvent<SlotSettings>): void {
		this.slots.delete(ev.action.id);
		this.targets.forget(ev.action.id);
	}

	override async onDidReceiveSettings(ev: DidReceiveSettingsEvent<SlotSettings>): Promise<void> {
		this.slots.set(ev.action.id, clampSlot(ev.payload.settings.slot));
		await this.render();
	}

	override async onKeyDown(ev: KeyDownEvent<SlotSettings>): Promise<void> {
		if (this.pages.current()) {
			const result = await this.pages.pressSlot((this.slots.get(ev.action.id) ?? 1) - 1);
			if (result === "alert") await ev.action.showAlert();
			else if (result === "ok") await ev.action.showOk();
			return;
		}
		if (this.store.online && this.targets.showsOverflow(ev.action.id)) {
			this.pages.open(overflowPage({ store: this.store, focus: focusAgent }));
			return;
		}
		const agent = this.targets.target(ev.action.id, this.store);
		if (!agent) return void (await ev.action.showAlert());
		// Open the split page only if the key showed the agent violet.
		const shown = { ...agent, advisory: this.targets.drewAdvisory(ev.action.id) };
		const jumped = await pressAgent(shown, { store: this.store, pages: this.pages, focus: focusAgent, split: this.split, answer: this.answer });
		if (!jumped) await ev.action.showAlert();
	}

	/** `animatedOnly` redraws just the spinning/pulsing keys (animation ticks), so static keys never flicker. */
	async render(frame = 0, animatedOnly = false): Promise<void> {
		if (this.pages.current()) {
			if (animatedOnly) return;
			const page = this.pages.render();
			await Promise.all(
				[...this.actions].map(async (a) => {
					if (!a.isKey()) return;
					// No agent target while a page shows, so a press after it closes but before the redraw alerts.
					this.targets.recordDrawn(a.id, undefined);
					await a.setImage(svgDataUrl(page.slots[(this.slots.get(a.id) ?? 1) - 1]?.face ?? BLANK));
				}),
			);
			return;
		}
		const content = slotAssignment(this.store.agents(), SLOT_COUNT);
		await Promise.all(
			[...this.actions].map(async (a) => {
				if (!a.isKey()) return;
				const c = content[(this.slots.get(a.id) ?? 1) - 1];
				if (animatedOnly && !animatesAgent(c.agent)) return;
				await a.setImage(svgDataUrl(slotFace(c.agent, c.overflow, this.store.online, frame)));
				this.targets.recordDrawn(a.id, c.agent, this.store.online ? c.overflow : 0);
			}),
		);
	}
}

function clampSlot(n: unknown): number {
	const v = Number(n);
	return Number.isInteger(v) && v >= 1 && v <= SLOT_COUNT ? v : 1;
}
