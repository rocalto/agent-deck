import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { gitRoot, HERDR_APP_BINS, herdrAppBin, projectFromGit } from "../src/herdrcore/commands";

const run = promisify(execFile);

describe("projectFromGit", () => {
	const fallback = async () => "/fallback/top";

	it("takes the parent of a common dir named .git", async () => {
		expect(await projectFromGit("/a/repo/.git", fallback)).toBe("/a/repo");
	});

	it("ignores a trailing newline or slash", async () => {
		expect(await projectFromGit("/a/repo/.git\n", fallback)).toBe("/a/repo");
		expect(await projectFromGit("/a/repo/.git/", fallback)).toBe("/a/repo");
	});

	it("falls back to the toplevel when the common dir is not named .git", async () => {
		expect(await projectFromGit("/a/repo.git", fallback)).toBe("/fallback/top");
		expect(await projectFromGit("/a/repo.git\n", async () => null)).toBeNull();
	});

	it("is null for empty output", async () => {
		expect(await projectFromGit("", fallback)).toBeNull();
		expect(await projectFromGit("\n", fallback)).toBeNull();
	});
});

describe("gitRoot with real git", () => {
	const git = (cwd: string, ...args: string[]) => run("/usr/bin/git", ["-C", cwd, ...args]);
	let dir: string;
	let repo: string;

	beforeAll(async () => {
		dir = await mkdtemp(path.join(os.tmpdir(), "agent-deck-git-"));
		repo = path.join(dir, "repo");
		await mkdir(path.join(repo, "sub"), { recursive: true });
		await git(repo, "init", "-q");
		await writeFile(path.join(repo, "sub", "file.txt"), "x\n");
		await git(repo, "add", ".");
		await git(repo, "-c", "user.name=test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "init");
		await git(repo, "worktree", "add", "-q", path.join(dir, "wt"));
		await mkdir(path.join(dir, "plain"));
	});

	afterAll(async () => {
		await rm(dir, { recursive: true, force: true });
	});

	async function rootOf(cwd: string): Promise<string | null> {
		const root = await gitRoot(cwd);
		return root === null ? null : realpath(root);
	}

	it("gives the main repository from the repository, a subfolder and a linked worktree", async () => {
		const main = await realpath(repo);
		expect(await rootOf(repo)).toBe(main);
		expect(await rootOf(path.join(repo, "sub"))).toBe(main);
		expect(await rootOf(path.join(dir, "wt"))).toBe(main);
		expect(await rootOf(path.join(dir, "wt", "sub"))).toBe(main);
	});

	it("is null outside any repository", async () => {
		expect(await gitRoot(path.join(dir, "plain"))).toBeNull();
	});
});

describe("herdrAppBin", () => {
	it("prefers the per-user Applications folder, then the system one", () => {
		const [user, system] = HERDR_APP_BINS;
		expect(system).toBe("/Applications/Herdr.app/Contents/MacOS/Herdr");
		expect(herdrAppBin(() => true)).toBe(user);
		expect(herdrAppBin((p) => p === system)).toBe(system);
		expect(herdrAppBin(() => false)).toBe(user);
	});
});
