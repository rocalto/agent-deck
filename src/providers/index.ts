import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { herdrProvider } from "./herdr";
import type { ProviderFactory } from "./provider";
import { tmuxProvider } from "./tmux";

export function selectProvider(config: unknown): ProviderFactory {
	if (config && typeof config === "object" && "provider" in config) {
		if (config.provider === "herdr") return herdrProvider;
		if (config.provider === "tmux" && "session" in config && typeof config.session === "string") {
			const session = config.session;
			return store => tmuxProvider(store, session);
		}
	}
	throw new Error("Invalid Agent Deck provider settings");
}

export function configuredProvider(): ProviderFactory {
	const file = join(homedir(), ".config", "agent-deck", "provider.json");
	try {
		return selectProvider(JSON.parse(readFileSync(file, "utf8")));
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return herdrProvider;
		throw error;
	}
}
