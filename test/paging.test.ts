import { describe, expect, it } from "vitest";
import { pageOf } from "../src/core/paging";

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("pageOf", () => {
	it("nine items fit on one page", () => {
		expect(pageOf(range(9), 0)).toEqual({ items: range(9), more: false, pages: 1 });
	});

	it("ten items go eight per page", () => {
		expect(pageOf(range(10), 0)).toEqual({ items: range(8), more: true, pages: 2 });
		expect(pageOf(range(10), 1)).toEqual({ items: [8, 9], more: true, pages: 2 });
	});

	it("a page past the last wraps to the first", () => {
		expect(pageOf(range(10), 2)).toEqual(pageOf(range(10), 0));
	});

	it("an empty list has one empty page", () => {
		expect(pageOf([], 0)).toEqual({ items: [], more: false, pages: 1 });
	});
});
