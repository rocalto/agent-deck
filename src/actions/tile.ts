import { action, type DidReceiveSettingsEvent, type KeyDownEvent, SingletonAction, type WillAppearEvent, type WillDisappearEvent } from "@elgato/streamdeck";
import { bottomFace, pressBottom, pressTile, showResult, type TileKeyDeps, type TileKind, tileBoardFace, tileKind } from "./bottom-key";
import { svgDataUrl } from "./render";

type TileSettings = { kind?: TileKind };

/** Bottom row: a Plan, Waiting or Working tile; Plan opens the focused project's page. While a page is open, the page's key of that kind. */
@action({ UUID: "dev.agentdeck.tile" })
export class TileAction extends SingletonAction<TileSettings> {
	private kinds = new Map<string, TileKind>();

	constructor(private readonly deps: TileKeyDeps) {
		super();
	}

	override async onWillAppear(ev: WillAppearEvent<TileSettings>): Promise<void> {
		this.kinds.set(ev.action.id, tileKind(ev.payload.settings.kind));
		await this.render();
	}

	override onWillDisappear(ev: WillDisappearEvent<TileSettings>): void {
		this.kinds.delete(ev.action.id);
	}

	override async onDidReceiveSettings(ev: DidReceiveSettingsEvent<TileSettings>): Promise<void> {
		this.kinds.set(ev.action.id, tileKind(ev.payload.settings.kind));
		await this.render();
	}

	override async onKeyDown(ev: KeyDownEvent<TileSettings>): Promise<void> {
		const kind = this.kinds.get(ev.action.id) ?? tileKind(ev.payload.settings.kind);
		await showResult(await pressBottom(this.deps.pages, kind, () => pressTile(kind, this.deps)), ev.action);
	}

	async render(): Promise<void> {
		await Promise.all(
			[...this.actions].map((a) => {
				if (!a.isKey()) return;
				const kind = this.kinds.get(a.id) ?? "plan";
				return a.setImage(svgDataUrl(bottomFace(this.deps.pages, kind, () => tileBoardFace(kind, this.deps.store))));
			}),
		);
	}
}
