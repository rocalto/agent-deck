import { DEFAULT_THRESHOLDS, type Thresholds } from "../core/advisory";

/** The Next key's settings: advisory thresholds in context percent. */
export type NextSettings = { splitAt?: number; planBelow?: number; finalAt?: number };

function percent(v: unknown, fallback: number): number {
	if (v === null || v === undefined || v === "") return fallback;
	const n = Number(v);
	return Number.isFinite(n) ? Math.min(100, Math.max(1, n)) : fallback;
}

/** Settings as thresholds: each defaults from DEFAULT_THRESHOLDS and is clamped to 1–100. */
export function thresholdsFrom(s: { [K in keyof NextSettings]?: unknown }): Thresholds {
	return {
		splitAt: percent(s.splitAt, DEFAULT_THRESHOLDS.splitAt),
		planBelow: percent(s.planBelow, DEFAULT_THRESHOLDS.planBelow),
		finalAt: percent(s.finalAt, DEFAULT_THRESHOLDS.finalAt),
	};
}
