import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { EventsProcess } from "./client";
import type { AppLayout } from "./model";

const run = promisify(execFile);
const TIMEOUT_MS = 5000;

/** The Stream Deck process has no shell PATH, so use absolute paths. */
export const HERDR_CORE_BIN = path.join(os.homedir(), ".local/bin/herdr-core");
/** Where Herdr.app may be installed, in the order they are tried: the per-user Applications folder, then the system one. */
export const HERDR_APP_BINS = [path.join(os.homedir(), "Applications"), "/Applications"].map((dir) => path.join(dir, "Herdr.app/Contents/MacOS/Herdr"));

/** The first Herdr.app binary that exists, checked on every call so moving the app needs no restart; the first candidate when none does, so the error names it. */
export function herdrAppBin(exists: (p: string) => boolean = fs.existsSync): string {
	return HERDR_APP_BINS.find((p) => exists(p)) ?? HERDR_APP_BINS[0];
}
export const HERDR_APP_ID = "dev.herdr.app";

export function spawnEvents(): EventsProcess {
	return spawn(HERDR_CORE_BIN, ["events", "--json"], { stdio: ["ignore", "pipe", "ignore"] });
}

/** What Herdr.app is showing (`Herdr ls`). Rejects when the app isn't open. */
export async function readLayout(): Promise<AppLayout> {
	const { stdout } = await run(herdrAppBin(), ["ls"], { timeout: TIMEOUT_MS });
	return JSON.parse(stdout) as AppLayout;
}

/** Show the agent in Herdr.app and bring the app forward. */
export async function focusAgent(terminal: string): Promise<void> {
	await run(herdrAppBin(), ["do", "agent.focus", JSON.stringify({ terminal })], { timeout: TIMEOUT_MS });
	await run("open", ["-b", HERDR_APP_ID], { timeout: TIMEOUT_MS });
}

/** Open a new Herdr space with one tab running `claude` with `task` as its first message, show it and bring the app forward. */
export async function openAgentSpace(o: { name: string; folder: string; task: string }): Promise<void> {
	const spec = { name: o.name, folder: o.folder, argv: ["claude"], task: o.task, focus: true };
	await run(herdrAppBin(), ["do", "space.new", JSON.stringify(spec)], { timeout: TIMEOUT_MS });
	await run("open", ["-b", HERDR_APP_ID], { timeout: TIMEOUT_MS });
}

/** Paste text into the agent and press enter. */
export async function promptAgent(terminal: string, text: string): Promise<void> {
	await run(HERDR_CORE_BIN, ["send", terminal, text], { timeout: TIMEOUT_MS });
}

/** Interrupt what the agent is doing (`herdr-core interrupt <t>`). */
export async function interruptAgent(terminal: string): Promise<void> {
	await run(HERDR_CORE_BIN, ["interrupt", terminal], { timeout: TIMEOUT_MS });
}

/** The agent's screen and history as text (`herdr-core read <t>`). */
export async function readScreen(terminal: string): Promise<string> {
	const { stdout } = await run(HERDR_CORE_BIN, ["read", terminal], { timeout: TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 });
	return stdout;
}

/** Press keys in the agent's terminal (`herdr-core keys <t> <keys...>`), e.g. a digit to pick a menu entry. */
export async function pressKeys(terminal: string, ...keys: string[]): Promise<void> {
	await run(HERDR_CORE_BIN, ["keys", terminal, ...keys], { timeout: TIMEOUT_MS });
}

/** The process in the foreground of a terminal (`herdr-core get <t> --json` → foreground.pid), or null when there is none. */
export async function foregroundPid(terminal: string): Promise<number | null> {
	const { stdout } = await run(HERDR_CORE_BIN, ["get", terminal, "--json"], { timeout: TIMEOUT_MS });
	const pid = (JSON.parse(stdout) as { foreground?: { pid?: unknown } | null }).foreground?.pid;
	return typeof pid === "number" ? pid : null;
}

/**
 * The project from git's common dir: its parent when it is a `.git` folder, so every worktree of a
 * repository maps to the main checkout. Otherwise (a bare or separate-git-dir layout) the `toplevel` fallback.
 */
export async function projectFromGit(commonDir: string, toplevel: () => Promise<string | null>): Promise<string | null> {
	const dir = commonDir.trim().replace(/\/+$/, "");
	if (!dir) return null;
	if (path.basename(dir) === ".git") return path.dirname(dir);
	return toplevel();
}

/** Main repository root for `cwd`, the same from any worktree of it, or null when it is in none or git fails. */
export async function gitRoot(cwd: string): Promise<string | null> {
	const git = async (...args: string[]) => (await run("/usr/bin/git", ["-C", cwd, "rev-parse", ...args], { timeout: TIMEOUT_MS })).stdout;
	try {
		const commonDir = await git("--path-format=absolute", "--git-common-dir");
		return await projectFromGit(commonDir, async () => (await git("--show-toplevel")).trim() || null);
	} catch {
		return null;
	}
}
