import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { claudeFiles, readFrom, TAIL_BYTES } from "../src/signals/files";

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(path.join(os.tmpdir(), "agent-deck-files-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function file(name: string, content: string | Buffer): string {
	const p = path.join(dir, name);
	mkdirSync(path.dirname(p), { recursive: true });
	writeFileSync(p, content);
	return p;
}

describe("readFrom", () => {
	it("reads from an offset up to the last newline and resumes after it", async () => {
		const p = file("t.jsonl", "one\ntwo\nthr");
		expect(await readFrom(p, 0)).toEqual({ text: "one\ntwo\n", size: 8 });
		expect(await readFrom(p, 4)).toEqual({ text: "two\n", size: 8 });
	});

	it("returns nothing and stays put when no full line has arrived", async () => {
		const p = file("t.jsonl", "one\npart");
		expect(await readFrom(p, 4)).toEqual({ text: "", size: 4 });
	});

	it("never splits a multi-byte character", async () => {
		// "é" is two bytes; the line after it is cut off mid-character.
		const bytes = Buffer.concat([Buffer.from("café\n", "utf8"), Buffer.from("né", "utf8").subarray(0, 2)]);
		const p = file("t.jsonl", bytes);
		const r = await readFrom(p, 0);
		expect(r).toEqual({ text: "café\n", size: Buffer.byteLength("café\n") });
		expect(r.text).not.toContain("�");
	});

	it("from < 0 starts at the last 262144 bytes", async () => {
		const line = `${"x".repeat(99)}\n`;
		const p = file("t.jsonl", line.repeat(3000));
		const total = 3000 * 100;
		const r = await readFrom(p, -1);
		expect(r.size).toBe(total);
		expect(Buffer.byteLength(r.text)).toBe(TAIL_BYTES);
		expect(TAIL_BYTES).toBe(262144);
	});

	it("from < 0 on a small file reads it all", async () => {
		const p = file("t.jsonl", "a\nb\n");
		expect(await readFrom(p, -1)).toEqual({ text: "a\nb\n", size: 4 });
	});

	it("an offset past the end reports the shorter size, so the reader starts over", async () => {
		const p = file("t.jsonl", "a\n");
		expect(await readFrom(p, 50)).toEqual({ text: "", size: 2 });
	});
});

describe("claudeFiles", () => {
	it("reads a session file by pid", async () => {
		file(".claude/sessions/42.json", '{"pid":42}');
		expect(await claudeFiles(dir).readSession(42)).toBe('{"pid":42}');
	});

	it("rejects a missing session file", async () => {
		await expect(claudeFiles(dir).readSession(7)).rejects.toThrow();
	});

	it("finds a transcript in any project directory", async () => {
		file(".claude/projects/-a/other.jsonl", "");
		const p = file(".claude/projects/-b/abc-123.jsonl", "");
		expect(await claudeFiles(dir).findTranscript("abc-123")).toBe(p);
	});

	it("returns null when no project has the transcript, or there are no projects", async () => {
		expect(await claudeFiles(dir).findTranscript("abc-123")).toBeNull();
		file(".claude/projects/-a/other.jsonl", "");
		expect(await claudeFiles(dir).findTranscript("abc-123")).toBeNull();
	});

	it("rejects a session id that could form a path", async () => {
		file(".claude/projects/-a/x.jsonl", "");
		file(".claude/x.jsonl", "");
		const files = claudeFiles(dir);
		for (const id of ["../x", "../../.claude/x", "a/b", "", ".", "a b"]) expect(await files.findTranscript(id)).toBeNull();
	});
});
