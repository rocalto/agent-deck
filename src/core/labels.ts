export interface LabelInput {
	name?: string | null;
	tabLabel?: string | null;
	workspaceLabel?: string | null;
	cwd?: string | null;
	kind?: string | null;
}

/** name → tab label (non-numeric) → workspace label (not "~") → cwd basename → kind → "agent". */
export function resolveLabel(i: LabelInput): string {
	const tab = i.tabLabel?.trim();
	const ws = i.workspaceLabel?.trim();
	const base = i.cwd?.replace(/\/+$/, "").split("/").pop();
	const candidates = [i.name?.trim(), tab && !/^\d+$/.test(tab) ? tab : undefined, ws && ws !== "~" ? ws : undefined, base, i.kind?.trim()];
	return candidates.find((c) => c) ?? "agent";
}
