import type { PlanProgress } from "./types";

/** The `deck.plan` label, "done/total" exactly; anything else is no plan. */
export function parsePlanLabel(raw: string | null | undefined): PlanProgress | null {
	const m = raw ? /^(\d+)\/(\d+)$/.exec(raw) : null;
	if (!m) return null;
	const done = Number(m[1]);
	const total = Number(m[2]);
	return total >= 1 && done <= total ? { done, total } : null;
}

/** A provider status progress percentage (whole number 0-100) as a plan out of 100. */
export function planFromProgress(progress: number | null | undefined): PlanProgress | null {
	if (typeof progress !== "number" || !Number.isInteger(progress) || progress < 0 || progress > 100) return null;
	return { done: progress, total: 100 };
}
