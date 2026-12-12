import { describe, expect, it } from "vitest";
import { PLAN_REPORT_SENTENCE, withPlanReport } from "../src/herdrcore/flow";

describe("withPlanReport", () => {
	it("pins the sentence", () =>
		expect(PLAN_REPORT_SENTENCE).toBe(
			'Report progress as you go: once you know how many steps the work has, and after each step you finish, run `herdr-core label "$HC_TERMINAL_ID" deck.plan=<done>/<total>` (start with 0/<total>).',
		));

	for (const cmd of ["/mattpocock-skills:implement", "/mattpocock-skills:tdd", "/mattpocock-skills:implement ticket 3", "/mattpocock-skills:tdd fix the parser"]) {
		it(`appends the sentence to "${cmd}"`, () => expect(withPlanReport(cmd)).toBe(`${cmd} ${PLAN_REPORT_SENTENCE}`));
	}

	for (const cmd of ["/mattpocock-skills:code-review", "/pr", "/mattpocock-skills:implementation-notes", "/mattpocock-skills:tddx"]) {
		it(`leaves "${cmd}" unchanged`, () => expect(withPlanReport(cmd)).toBe(cmd));
	}

	it("does not add the sentence twice", () => {
		const once = `/mattpocock-skills:implement ${PLAN_REPORT_SENTENCE}`;
		expect(withPlanReport(once)).toBe(once);
	});
});
