import { action, type KeyDownEvent, SingletonAction, type WillAppearEvent } from "@elgato/streamdeck";
import { swarmKeyFace } from "../core/faces";
import { bottomFace, pressBottom, showResult, startSwarmTriage, type SwarmKeyDeps } from "./bottom-key";
import { svgDataUrl } from "./render";

/** Bottom row: the Swarm key opens a triage of the focused project's open issues; while a page is open, the page's Swarm key. */
@action({ UUID: "dev.agentdeck.swarm" })
export class SwarmAction extends SingletonAction {
	constructor(private readonly deps: SwarmKeyDeps) {
		super();
	}

	override async onWillAppear(_ev: WillAppearEvent): Promise<void> {
		await this.render();
	}

	override async onKeyDown(ev: KeyDownEvent): Promise<void> {
		await showResult(await pressBottom(this.deps.pages, "swarm", () => startSwarmTriage(this.deps)), ev.action);
	}

	async render(): Promise<void> {
		const { pages, store, openSpace } = this.deps;
		const face = svgDataUrl(bottomFace(pages, "swarm", () =>
			swarmKeyFace(store.online, openSpace ? store.focusedProject() : null)));
		await Promise.all([...this.actions].map((a) => (a.isKey() ? a.setImage(face) : undefined)));
	}
}
