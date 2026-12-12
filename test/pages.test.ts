import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type BottomKey, type Page, type PageSlot, type PressResult, PageController } from "../src/core/pages";

function page(id: string, slots: Array<PageSlot | null>): Page {
	return { id, slots: () => slots };
}

function slot(result: PressResult | Error): PageSlot {
	return { face: "f", press: () => (result instanceof Error ? Promise.reject(result) : Promise.resolve(result)) };
}

describe("PageController", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("open sets the current page and tells listeners", () => {
		const pages = new PageController();
		const fn = vi.fn();
		pages.onChange(fn);
		const p = page("a", []);
		pages.open(p);
		expect(pages.current()).toBe(p);
		expect(fn).toHaveBeenCalledTimes(1);
	});

	it("pressBack closes and tells listeners", () => {
		const pages = new PageController();
		const fn = vi.fn();
		pages.open(page("a", []));
		pages.onChange(fn);
		pages.pressBack();
		expect(pages.current()).toBeNull();
		expect(fn).toHaveBeenCalledTimes(1);
	});

	it("onChange returns an unsubscribe", () => {
		const pages = new PageController();
		const fn = vi.fn();
		const off = pages.onChange(fn);
		off();
		pages.open(page("a", []));
		expect(fn).not.toHaveBeenCalled();
	});

	it("closes after 30 000 ms without a press", () => {
		const pages = new PageController();
		pages.open(page("a", []));
		vi.advanceTimersByTime(29_999);
		expect(pages.current()).not.toBeNull();
		vi.advanceTimersByTime(1);
		expect(pages.current()).toBeNull();
	});

	it("a press resets the clock", async () => {
		const pages = new PageController();
		pages.open(page("a", [slot("stay")]));
		pages.render();
		vi.advanceTimersByTime(20_000);
		expect(await pages.pressSlot(0)).toBe("stay");
		vi.advanceTimersByTime(20_000);
		expect(pages.current()).not.toBeNull();
		vi.advanceTimersByTime(10_000);
		expect(pages.current()).toBeNull();
	});

	it("uses injected timers and timeout", () => {
		let fire: (() => void) | undefined;
		const timers = { set: vi.fn((fn: () => void) => ((fire = fn), 1)), clear: vi.fn() };
		const pages = new PageController({ timeoutMs: 500, timers });
		pages.open(page("a", []));
		expect(timers.set).toHaveBeenCalledWith(expect.any(Function), 500);
		fire?.();
		expect(pages.current()).toBeNull();
	});

	it("\"close\" closes; \"stay\" and \"alert\" do not", async () => {
		const pages = new PageController();
		pages.open(page("a", [slot("close"), slot("stay"), slot("alert")]));
		pages.render();
		expect(await pages.pressSlot(1)).toBe("stay");
		expect(await pages.pressSlot(2)).toBe("alert");
		expect(pages.current()).not.toBeNull();
		expect(await pages.pressSlot(0)).toBe("close");
		expect(pages.current()).toBeNull();
	});

	it("presses act on the slots last rendered", async () => {
		const shown = vi.fn(() => Promise.resolve<PressResult>("stay"));
		const later = vi.fn(() => Promise.resolve<PressResult>("stay"));
		let slots: Array<PageSlot | null> = [{ face: "shown", press: shown }];
		const pages = new PageController();
		pages.open({ id: "a", slots: () => slots });
		pages.render();
		slots = [{ face: "later", press: later }];
		await pages.pressSlot(0);
		expect(shown).toHaveBeenCalledTimes(1);
		expect(later).not.toHaveBeenCalled();
	});

	it("\"none\" before any render, for an empty slot, or a slot without a handler", async () => {
		const pages = new PageController();
		expect(await pages.pressSlot(0)).toBe("none");
		pages.open(page("a", [slot("close"), null, { face: "f" }]));
		expect(await pages.pressSlot(0)).toBe("none");
		pages.render();
		expect(await pages.pressSlot(1)).toBe("none");
		expect(await pages.pressSlot(2)).toBe("none");
		expect(await pages.pressSlot(8)).toBe("none");
		expect(pages.current()).not.toBeNull();
	});

	it("a press after close does nothing", async () => {
		const press = vi.fn(() => Promise.resolve<PressResult>("stay"));
		const pages = new PageController();
		pages.open(page("a", [{ face: "f", press }]));
		pages.render();
		pages.close();
		expect(await pages.pressSlot(0)).toBe("none");
		expect(press).not.toHaveBeenCalled();
	});

	it("render with no page draws nothing", () => {
		expect(new PageController().render()).toEqual({ slots: [], bottom: {} });
	});

	it("render returns the slots and an empty bottom for a page without bottom keys", () => {
		const s = [slot("stay"), null];
		const pages = new PageController();
		pages.open(page("a", s));
		expect(pages.render()).toEqual({ slots: s, bottom: {} });
	});

	it("lastRender gives what the keys show without drawing the page again", () => {
		let draws = 0;
		const pages = new PageController();
		pages.open({ id: "a", slots: () => [{ face: `f${++draws}` }], bottom: () => ({ flow: { face: `b${draws}` } }) });
		const drawn = pages.render();
		expect(pages.lastRender()).toBe(drawn);
		expect(pages.lastRender().bottom.flow?.face).toBe("b1");
		expect(draws).toBe(1);
	});

	it("lastRender draws a page not yet drawn, and nothing with no page", () => {
		const pages = new PageController();
		expect(pages.lastRender()).toEqual({ slots: [], bottom: {} });
		pages.open({ id: "a", slots: () => [], bottom: () => ({ plan: { face: "p" } }) });
		expect(pages.lastRender().bottom.plan?.face).toBe("p");
	});

	it("opening a second page replaces the first and restarts the clock", async () => {
		const first = vi.fn(() => Promise.resolve<PressResult>("stay"));
		const pages = new PageController();
		pages.open(page("a", [{ face: "f", press: first }]));
		pages.render();
		vi.advanceTimersByTime(20_000);
		const b = page("b", []);
		pages.open(b);
		expect(pages.current()).toBe(b);
		// The first page's slots are not what the keys show any more.
		expect(await pages.pressSlot(0)).toBe("none");
		expect(first).not.toHaveBeenCalled();
		vi.advanceTimersByTime(20_000);
		expect(pages.current()).toBe(b);
		vi.advanceTimersByTime(10_000);
		expect(pages.current()).toBeNull();
	});

	it("a rejecting handler yields \"alert\" and the page stays open", async () => {
		const pages = new PageController();
		pages.open(page("a", [slot(new Error("boom"))]));
		pages.render();
		expect(await pages.pressSlot(0)).toBe("alert");
		expect(pages.current()).not.toBeNull();
	});

	it("\"close\" does not close a page opened while the press ran", async () => {
		let finish: (r: PressResult) => void = () => {};
		const pages = new PageController();
		pages.open(page("a", [{ face: "f", press: () => new Promise((r) => (finish = r)) }]));
		pages.render();
		const pressed = pages.pressSlot(0);
		const b = page("b", []);
		pages.open(b);
		finish("close");
		expect(await pressed).toBe("close");
		expect(pages.current()).toBe(b);
	});
	describe("a press in flight", () => {
		function held() {
			let finish: (r: PressResult) => void = () => {};
			const press = vi.fn(() => new Promise<PressResult>((r) => (finish = r)));
			return { press, finish: (r: PressResult) => finish(r) };
		}

		it("ignores further presses until it finishes", async () => {
			const h = held();
			const other = vi.fn(() => Promise.resolve<PressResult>("stay"));
			const pages = new PageController();
			pages.open(page("a", [{ face: "f", press: h.press }, { face: "g", press: other }]));
			pages.render();
			const first = pages.pressSlot(0);
			expect(await pages.pressSlot(0)).toBe("none");
			expect(await pages.pressSlot(1)).toBe("none");
			expect(h.press).toHaveBeenCalledTimes(1);
			expect(other).not.toHaveBeenCalled();
			h.finish("stay");
			expect(await first).toBe("stay");
			expect(await pages.pressSlot(1)).toBe("stay");
			expect(other).toHaveBeenCalledTimes(1);
		});

		it("a rejected press also ends it", async () => {
			const pages = new PageController();
			pages.open(page("a", [slot(new Error("boom")), slot("stay")]));
			pages.render();
			expect(await pages.pressSlot(0)).toBe("alert");
			expect(await pages.pressSlot(1)).toBe("stay");
		});

		it("tells listeners when it starts and when it ends", async () => {
			const h = held();
			const pages = new PageController();
			pages.open(page("a", [{ face: "f", press: h.press }]));
			pages.render();
			const fn = vi.fn();
			pages.onChange(fn);
			const pressed = pages.pressSlot(0);
			expect(fn).toHaveBeenCalledTimes(1);
			h.finish("stay");
			await pressed;
			expect(fn).toHaveBeenCalledTimes(2);
		});

		it("Back still closes the page, and the late \"close\" leaves a page opened afterwards alone", async () => {
			const h = held();
			const pages = new PageController();
			pages.open(page("a", [{ face: "f", press: h.press }]));
			pages.render();
			const pressed = pages.pressSlot(0);
			pages.pressBack();
			expect(pages.current()).toBeNull();
			const b = page("b", []);
			pages.open(b);
			h.finish("close");
			expect(await pressed).toBe("close");
			expect(pages.current()).toBe(b);
		});
	});

	describe("bottom keys", () => {
		function withBottom(bottom: Partial<Record<BottomKey, PageSlot>>, slots: Array<PageSlot | null> = []): Page {
			return { id: "b", slots: () => slots, bottom: () => bottom };
		}

		it("render returns the bottom keys the page draws", () => {
			const flow = slot("stay");
			const pages = new PageController();
			pages.open(withBottom({ flow }));
			expect(pages.render()).toEqual({ slots: [], bottom: { flow } });
		});

		it("pressBottom runs the handler drawn at the last render", async () => {
			const shown = vi.fn(() => Promise.resolve<PressResult>("stay"));
			const later = vi.fn(() => Promise.resolve<PressResult>("stay"));
			let bottom: Partial<Record<BottomKey, PageSlot>> = { flow: { face: "shown", press: shown } };
			const pages = new PageController();
			pages.open({ id: "a", slots: () => [], bottom: () => bottom });
			pages.render();
			bottom = { flow: { face: "later", press: later } };
			expect(await pages.pressBottom("flow")).toBe("stay");
			expect(shown).toHaveBeenCalledTimes(1);
			expect(later).not.toHaveBeenCalled();
		});

		it("\"none\" for a key the page did not draw, or before any render", async () => {
			const pages = new PageController();
			expect(await pages.pressBottom("flow")).toBe("none");
			pages.open(withBottom({ flow: slot("stay"), plan: { face: "f" } }));
			expect(await pages.pressBottom("flow")).toBe("none");
			pages.render();
			expect(await pages.pressBottom("swarm")).toBe("none");
			expect(await pages.pressBottom("plan")).toBe("none");
			expect(pages.current()).not.toBeNull();
		});

		it("\"ok\" closes the page like \"close\" and is returned", async () => {
			const pages = new PageController();
			pages.open(withBottom({ flow: slot("ok") }, [slot("ok")]));
			pages.render();
			expect(await pages.pressBottom("flow")).toBe("ok");
			expect(pages.current()).toBeNull();
			pages.open(page("a", [slot("ok")]));
			pages.render();
			expect(await pages.pressSlot(0)).toBe("ok");
			expect(pages.current()).toBeNull();
		});

		it("shares the in-flight lock with slot presses", async () => {
			let finish: (r: PressResult) => void = () => {};
			const held = vi.fn(() => new Promise<PressResult>((r) => (finish = r)));
			const other = vi.fn(() => Promise.resolve<PressResult>("stay"));
			const pages = new PageController();
			pages.open(withBottom({ flow: { face: "f", press: held }, working: { face: "g", press: other } }, [{ face: "s", press: other }]));
			pages.render();
			const first = pages.pressBottom("flow");
			expect(await pages.pressBottom("working")).toBe("none");
			expect(await pages.pressSlot(0)).toBe("none");
			expect(other).not.toHaveBeenCalled();
			finish("stay");
			expect(await first).toBe("stay");
			expect(await pages.pressSlot(0)).toBe("stay");
			// A slot press in flight also blocks bottom keys.
			const slotHeld = vi.fn(() => new Promise<PressResult>((r) => (finish = r)));
			pages.open(withBottom({ flow: { face: "f", press: other } }, [{ face: "s", press: slotHeld }]));
			pages.render();
			const second = pages.pressSlot(0);
			expect(await pages.pressBottom("flow")).toBe("none");
			finish("stay");
			await second;
			expect(other).toHaveBeenCalledTimes(1);
		});
	});

	describe("Back", () => {
		it("a page whose back() returns true stays open, restarts the clock and tells listeners", () => {
			const back = vi.fn(() => true);
			const pages = new PageController();
			pages.open({ id: "a", slots: () => [], back });
			vi.advanceTimersByTime(20_000);
			const fn = vi.fn();
			pages.onChange(fn);
			pages.pressBack();
			expect(back).toHaveBeenCalledTimes(1);
			expect(pages.current()).not.toBeNull();
			expect(fn).toHaveBeenCalledTimes(1);
			vi.advanceTimersByTime(29_999);
			expect(pages.current()).not.toBeNull();
			vi.advanceTimersByTime(1);
			expect(pages.current()).toBeNull();
		});

		it("a page whose back() returns false closes", () => {
			const pages = new PageController();
			pages.open({ id: "a", slots: () => [], back: () => false });
			pages.pressBack();
			expect(pages.current()).toBeNull();
		});

		it("Back during a press in flight closes without asking the page", async () => {
			let finish: (r: PressResult) => void = () => {};
			const back = vi.fn(() => true);
			const pages = new PageController();
			pages.open({ id: "a", slots: () => [{ face: "f", press: () => new Promise((r) => (finish = r)) }], back });
			pages.render();
			const pressed = pages.pressSlot(0);
			pages.pressBack();
			expect(back).not.toHaveBeenCalled();
			expect(pages.current()).toBeNull();
			finish("stay");
			await pressed;
		});
	});
});
