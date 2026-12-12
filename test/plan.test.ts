import { describe, expect, it } from "vitest";
import { parsePlanLabel, planFromProgress } from "../src/core/plan";

describe("parsePlanLabel", () => {
	it("reads done/total", () => {
		expect(parsePlanLabel("3/7")).toEqual({ done: 3, total: 7 });
		expect(parsePlanLabel("0/5")).toEqual({ done: 0, total: 5 });
	});
	it("rejects anything else", () => {
		for (const bad of ["7/3", "3/0", "-1/4", "a/b", "3", "3/7/9", " 3/7", "", null, undefined]) expect(parsePlanLabel(bad)).toBeNull();
	});
});

describe("planFromProgress", () => {
	it("reads a whole percentage as done out of 100", () => {
		expect(planFromProgress(40)).toEqual({ done: 40, total: 100 });
	});
	it("rejects missing, out-of-range and fractional values", () => {
		for (const bad of [null, undefined, -1, 101, 12.5]) expect(planFromProgress(bad)).toBeNull();
	});
});
