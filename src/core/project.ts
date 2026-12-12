/** Git root per working directory, looked up once each. */
export class ProjectResolver {
	/** Per cwd, the lookup in flight or done; a failed lookup is kept as null. */
	private roots = new Map<string, Promise<string | null>>();

	constructor(private gitRoot: (cwd: string) => Promise<string | null>) {}

	resolve(cwd: string): Promise<string | null> {
		let root = this.roots.get(cwd);
		if (!root) {
			root = this.gitRoot(cwd).catch(() => null);
			this.roots.set(cwd, root);
		}
		return root;
	}
}
