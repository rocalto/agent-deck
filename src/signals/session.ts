/** `~/.claude/sessions/<pid>.json`: the session id, only when the file belongs to `pid`. */
export function parseSession(json: string, pid: number): { sessionId: string } | null {
	let v: unknown;
	try {
		v = JSON.parse(json);
	} catch {
		return null;
	}
	if (typeof v !== "object" || v === null) return null;
	const s = v as { pid?: unknown; sessionId?: unknown };
	if (s.pid !== pid || typeof s.sessionId !== "string" || s.sessionId === "") return null;
	return { sessionId: s.sessionId };
}
