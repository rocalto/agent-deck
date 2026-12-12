import type { FlowKeyDeps, SwarmKeyDeps } from "../actions/bottom-key";
import type { AgentPressDeps } from "../actions/press-agent";
import type { SentLog } from "../core/flow-commands";
import type { PageController } from "../core/pages";
import type { AgentStore } from "../core/store";
import type { AgentProvider } from "./provider";

export function bindControls(provider: AgentProvider, store: AgentStore, pages: PageController, sent: SentLog) {
	const { questions, flow, settleThenSend, openSpace } = provider;
	const shared = { store, pages, refresh: () => provider.refresh() };
	const agent: AgentPressDeps = {
		store, pages, focus: id => provider.focus(id),
		split: settleThenSend && { store, settleThenSend: settleThenSend.bind(provider) },
		answer: questions && {
			store,
			readScreen: id => questions.readScreen(id),
			pressKeys: (id, ...keys) => questions.pressKeys(id, ...keys),
			settle: () => new Promise(resolve => setTimeout(resolve, 800)),
		},
	};
	const flowKey: FlowKeyDeps = {
		...shared,
		menu: flow && { store, sent, canSend: a => flow.canSend(a), send: (id, text) => flow.send(id, text) },
	};
	const swarm: SwarmKeyDeps = { ...shared, openSpace: openSpace?.bind(provider) };
	return { agent, flow: flowKey, swarm };
}
