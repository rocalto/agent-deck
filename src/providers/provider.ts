import type { AgentStore } from "../core/store";
import type { AgentView } from "../core/types";

/** A single provider owns the store's live data for the lifetime of the plugin. */
export interface AgentProvider {
	start(): void;
	stop(): void;
	focus(paneId: string): Promise<void>;
	/** Refresh the selection before any action that depends on the focused agent. */
	refresh(): Promise<void>;
	flow?: {
		canSend(agent: AgentView): boolean;
		send(terminalId: string, text: string): Promise<void>;
	};
	openSpace?(request: { name: string; folder: string; task: string }): Promise<void>;
	questions?: {
		readScreen(terminalId: string): Promise<string>;
		pressKeys(terminalId: string, ...keys: string[]): Promise<void>;
	};
	settleThenSend?(terminalId: string, text: string): Promise<boolean>;
}

export type ProviderFactory = (store: AgentStore) => AgentProvider;
