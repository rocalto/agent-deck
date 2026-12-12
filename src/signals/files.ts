import { open, readdir, readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/** How much of a transcript's end a first read takes. */
export const TAIL_BYTES = 262144;

const NEWLINE = 0x0a;

/**
 * Whole lines from byte `from` (or the last TAIL_BYTES when `from` < 0), and the offset just after the last
 * newline read, where the next read resumes. Cutting at a newline byte never splits a multi-byte character.
 */
export async function readFrom(file: string, from: number): Promise<{ text: string; size: number }> {
	const handle = await open(file, "r");
	try {
		const fileSize = (await handle.stat()).size;
		const start = from < 0 ? Math.max(0, fileSize - TAIL_BYTES) : from;
		// Shorter than where we left off: report it, and the reader starts over.
		if (start > fileSize) return { text: "", size: fileSize };
		const buf = Buffer.alloc(fileSize - start);
		const { bytesRead } = await handle.read(buf, 0, buf.length, start);
		const end = buf.subarray(0, bytesRead).lastIndexOf(NEWLINE) + 1;
		return { text: buf.subarray(0, end).toString("utf8"), size: start + end };
	} finally {
		await handle.close();
	}
}

/** A Claude session id: letters, digits and dashes, so it can never form a path. */
const SESSION_ID = /^[A-Za-z0-9-]+$/;

/** Claude Code's own files under `<home>/.claude`. */
export function claudeFiles(home = os.homedir()) {
	const claude = path.join(home, ".claude");
	return {
		/** Text of `<home>/.claude/sessions/<pid>.json`; rejects when missing. */
		readSession(pid: number): Promise<string> {
			if (!Number.isInteger(pid) || pid <= 0) return Promise.reject(new Error(`bad pid ${pid}`));
			return readFile(path.join(claude, "sessions", `${pid}.json`), "utf8");
		},
		/** Path of `<sessionId>.jsonl` in a directory directly under `<home>/.claude/projects`, or null. */
		async findTranscript(sessionId: string): Promise<string | null> {
			if (!SESSION_ID.test(sessionId)) return null;
			const projects = path.join(claude, "projects");
			let dirs;
			try {
				dirs = await readdir(projects, { withFileTypes: true });
			} catch {
				return null;
			}
			for (const d of dirs) {
				if (!d.isDirectory()) continue;
				const candidate = path.join(projects, d.name, `${sessionId}.jsonl`);
				try {
					if ((await stat(candidate)).isFile()) return candidate;
				} catch {
					// not in this project
				}
			}
			return null;
		},
	};
}
