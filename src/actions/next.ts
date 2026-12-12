import { action, type DidReceiveSettingsEvent, type KeyDownEvent, SingletonAction, type WillAppearEvent } from "@elgato/streamdeck";
import { nextTarget } from "../core/attention";
import { backFace, nextFace } from "../core/faces";
import type { PageController } from "../core/pages";
import type { AgentStore } from "../core/store";
import { focusAgent } from "../herdrcore/commands";
import type { AnswerPageDeps } from "../pages/answer";
import type { SplitPageDeps } from "../pages/split";
import { type NextSettings, thresholdsFrom } from "./next-settings";
import { pressAgent } from "./press-agent";
import { svgDataUrl } from "./render";

/** Key 1: blocked/advisory/done counter; press jumps to the longest-waiting agent. Back while a page is open: the page may handle it and stay open, else it closes. */
@action({ UUID: "dev.agentdeck.next" })
export class NextAction extends SingletonAction<NextSettings> {
	constructor(
		private readonly store: AgentStore,
		private readonly pages: PageController,
		private readonly split: SplitPageDeps,
		private readonly answer: AnswerPageDeps,
	) {
		super();
	}

	override async onWillAppear(ev: WillAppearEvent<NextSettings>): Promise<void> {
		this.store.setThresholds(thresholdsFrom(ev.payload.settings));
		if (ev.action.isKey()) await ev.action.setImage(this.image());
	}

	override onDidReceiveSettings(ev: DidReceiveSettingsEvent<NextSettings>): void {
		this.store.setThresholds(thresholdsFrom(ev.payload.settings));
	}

	override async onKeyDown(ev: KeyDownEvent<NextSettings>): Promise<void> {
		if (this.pages.current()) return this.pages.pressBack();
		const target = this.store.online ? nextTarget(this.store.agents()) : null;
		if (!target) return void (await (this.store.online ? ev.action.showOk() : ev.action.showAlert()));
		const jumped = await pressAgent(target, { store: this.store, pages: this.pages, focus: focusAgent, split: this.split, answer: this.answer });
		if (!jumped) await ev.action.showAlert();
	}

	async render(frame = 0, animatedOnly = false): Promise<void> {
		if (animatedOnly && !this.store.agents().some((a) => a.status === "blocked")) return;
		const img = this.image(frame);
		await Promise.all([...this.actions].map((a) => (a.isKey() ? a.setImage(img) : undefined)));
	}

	private image(frame = 0): string {
		const draw = this.pages.current() ? backFace : nextFace;
		return svgDataUrl(draw(this.store.agents(), this.store.online, frame));
	}
}
