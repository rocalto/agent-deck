import type { ProjectResolver } from "../core/project";
import type { AgentStore } from "../core/store";

/** Resolves the project of every agent cwd the store has not seen and applies it. */
export class ProjectWatcher {
	/** Cwds already sent to the resolver. */
	private asked = new Set<string>();
	private unsubscribe: (() => void) | null = null;

	constructor(
		private store: AgentStore,
		private resolver: ProjectResolver,
	) {}

	start(): void {
		if (this.unsubscribe) return;
		this.unsubscribe = this.store.onChange(() => this.onStoreChange());
		this.onStoreChange();
	}

	stop(): void {
		this.unsubscribe?.();
		this.unsubscribe = null;
	}

	private onStoreChange(): void {
		for (const a of this.store.agents()) {
			if (a.cwd === null || this.asked.has(a.cwd)) continue;
			const cwd = a.cwd;
			this.asked.add(cwd);
			void this.resolver.resolve(cwd).then((project) => this.store.applyProject(cwd, project));
		}
	}
}
