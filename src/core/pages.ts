/** What a press on a page key asks for: close the page, keep it, or show the key's alert. */
export type PressResult = "close" | "stay" | "alert" | "ok"; // "ok": close, and the pressed key flashes OK

export type BottomKey = "flow" | "swarm" | "plan" | "waiting" | "working";

export interface PageSlot {
	face: string;
	press?: () => Promise<PressResult>;
}

export interface Page {
	id: string;
	/** Index 0..8 = slot keys 1..9. */
	slots(): Array<PageSlot | null>;
	/** Bottom-row keys this page draws. A key it leaves out is blank and inert while the page is open. */
	bottom?(): Partial<Record<BottomKey, PageSlot>>;
	/** Back was pressed. True: handled, the page stays open. False or absent: the page closes. */
	back?(): boolean;
}

export interface Rendered {
	slots: Array<PageSlot | null>;
	bottom: Partial<Record<BottomKey, PageSlot>>;
}

export interface PageTimers {
	set(fn: () => void, ms: number): unknown;
	clear(handle: unknown): void;
}

const REAL_TIMERS: PageTimers = {
	set: (fn, ms) => setTimeout(fn, ms),
	clear: (handle) => clearTimeout(handle as NodeJS.Timeout),
};

/** The page the deck shows in place of the agent board, closed by Back, a closing press or 30 s without a press. */
export class PageController {
	private page: Page | null = null;
	/** What the keys show: the slots and bottom keys from the last render of the current page. */
	private shown: Rendered | null = null;
	private timer: unknown = undefined;
	/** A press handler is running; further slot and bottom presses are ignored until it ends. */
	private pressing = false;
	private readonly listeners = new Set<() => void>();
	private readonly timeoutMs: number;
	private readonly timers: PageTimers;

	constructor(opts: { timeoutMs?: number; timers?: PageTimers } = {}) {
		this.timeoutMs = opts.timeoutMs ?? 30_000;
		this.timers = opts.timers ?? REAL_TIMERS;
	}

	open(page: Page): void {
		this.page = page;
		this.shown = null;
		this.restartClock();
		this.emit();
	}

	close(): void {
		if (!this.page) return;
		this.page = null;
		this.shown = null;
		this.stopClock();
		this.emit();
	}

	current(): Page | null {
		return this.page;
	}

	/** Draw: returns the nine slots and the bottom keys, and remembers both as what the keys show. */
	render(): Rendered {
		this.shown = this.page ? { slots: this.page.slots(), bottom: this.page.bottom?.() ?? {} } : null;
		return this.shown ?? { slots: [], bottom: {} };
	}

	/** What the keys show: the last render of the current page, drawn now only if it has not been drawn yet. */
	lastRender(): Rendered {
		return this.shown ?? this.render();
	}

	/** Press slot index 0..8 as last rendered. "none" when no page, empty slot, no press handler, or a press still running. */
	pressSlot(index: number): Promise<PressResult | "none"> {
		return this.press((shown) => shown.slots[index]);
	}

	/** Press a bottom key as last rendered, by the same rules as pressSlot. */
	pressBottom(key: BottomKey): Promise<PressResult | "none"> {
		return this.press((shown) => shown.bottom[key]);
	}

	/** Back: the page may handle it and stay open; otherwise, or while a press runs, the page closes. */
	pressBack(): void {
		if (!this.page) return;
		if (!this.pressing && this.page.back?.()) {
			this.restartClock();
			this.emit();
			return;
		}
		this.close();
	}

	/** Fires on open, close, and when a press starts and ends. Returns an unsubscribe. */
	onChange(fn: () => void): () => void {
		this.listeners.add(fn);
		return () => this.listeners.delete(fn);
	}

	private async press(pick: (shown: Rendered) => PageSlot | null | undefined): Promise<PressResult | "none"> {
		const page = this.page;
		if (!page || this.pressing) return "none";
		this.restartClock();
		const press = this.shown ? pick(this.shown)?.press : undefined;
		if (!press) return "none";
		this.pressing = true;
		let result: PressResult;
		try {
			// Started before the emit, so the redraw shows what the handler set up before its first wait.
			const run = press();
			this.emit();
			result = await run;
		} catch {
			result = "alert";
		}
		this.pressing = false;
		// Only close the page that was pressed, not one opened while the press ran.
		if ((result === "close" || result === "ok") && this.page === page) this.close();
		else this.emit();
		return result;
	}

	private restartClock(): void {
		this.stopClock();
		this.timer = this.timers.set(() => {
			this.timer = undefined;
			this.close();
		}, this.timeoutMs);
	}

	private stopClock(): void {
		if (this.timer === undefined) return;
		this.timers.clear(this.timer);
		this.timer = undefined;
	}

	private emit(): void {
		for (const fn of [...this.listeners]) fn();
	}
}
