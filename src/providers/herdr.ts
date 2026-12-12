import { isEligible } from "../core/flow-commands";
import { ProjectResolver } from "../core/project";
import { settleThenSend } from "../core/send";
import { HerdrCoreClient } from "../herdrcore/client";
import { focusAgent, foregroundPid, gitRoot, interruptAgent, openAgentSpace, pressKeys, promptAgent, readLayout, readScreen, spawnEvents } from "../herdrcore/commands";
import { withPlanReport } from "../herdrcore/flow";
import { claudeFiles, readFrom } from "../signals/files";
import { ProjectWatcher } from "../signals/projects";
import { SignalReader } from "../signals/reader";
import type { ProviderFactory } from "./provider";

export const herdrProvider: ProviderFactory = (store) => {
	const client = new HerdrCoreClient({ store, spawnEvents, readLayout });
	const reader = new SignalReader({ store, foregroundPid, ...claudeFiles(), readFrom });
	const projects = new ProjectWatcher(store, new ProjectResolver(gitRoot));
	return {
		start() {
			client.start();
			reader.start();
			projects.start();
		},
		stop() {
			projects.stop();
			reader.stop();
			client.stop();
		},
		focus: focusAgent,
		refresh: () => client.refresh(),
		flow: {
			canSend: isEligible,
			send: (id, text) => promptAgent(id, withPlanReport(text)),
		},
		openSpace: openAgentSpace,
		questions: { readScreen, pressKeys },
		settleThenSend: (id, text) => settleThenSend(text, {
			interrupt: () => interruptAgent(id),
			status: () => store.byTerminalId(id)?.status,
			send: (command) => promptAgent(id, command),
			sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
		}),
	};
};
