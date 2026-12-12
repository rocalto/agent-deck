import { action, type KeyDownEvent, SingletonAction, type WillAppearEvent } from "@elgato/streamdeck";
import { canOpenFlowMenu } from "../pages/flow-menu";
import { flowKeyFace } from "../core/faces";
import { parseCommandList } from "../core/flow-commands";
import { bottomFace, type FlowKeyDeps, openFlowMenu, pressBottom, showResult } from "./bottom-key";
import { svgDataUrl } from "./render";

/** Old `title` and `command` settings from Flow step keys are ignored. */
type FlowSettings = { commands?: string };

/** Bottom row: opens the Flow menu, with the agent on screen preselected; while a page is open, the page's Flow key. */
@action({ UUID: "dev.agentdeck.flow" })
export class FlowAction extends SingletonAction<FlowSettings> {
	constructor(private readonly deps: FlowKeyDeps) {
		super();
	}

	override async onWillAppear(_ev: WillAppearEvent<FlowSettings>): Promise<void> {
		await this.render();
	}

	override async onKeyDown(ev: KeyDownEvent<FlowSettings>): Promise<void> {
		const commands = parseCommandList(ev.payload.settings.commands);
		await showResult(await pressBottom(this.deps.pages, "flow", () => openFlowMenu(this.deps, commands)), ev.action);
	}

	async render(): Promise<void> {
		const { pages, store, menu } = this.deps;
		const face = svgDataUrl(bottomFace(pages, "flow", () =>
			flowKeyFace(store.online, !!menu && canOpenFlowMenu(store, menu.canSend))));
		await Promise.all([...this.actions].map((a) => (a.isKey() ? a.setImage(face) : undefined)));
	}
}
