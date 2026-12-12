# Security policy

Report vulnerabilities through the repository's Security tab using "Report a vulnerability". Include the affected version, steps with fictional data and the impact. Keep sensitive details out of public issues. Maintainers apply fixes to the main branch.

## What the plugin can access

The tmux provider reads pane identifiers, selection flags and the `@agent-deck` tag in the configured session. It selects windows and panes. It does not read terminal history or type into panes. Anyone who can change these tags can change the labels and states you see. Keep the provider configuration under your control.

The Herdr provider reads the Herdr event stream and app layout. It uses Git to group worktrees. It reads Claude session metadata in `~/.claude/sessions` and transcript files in `~/.claude/projects` for token usage. It reads terminal history to recognise Claude questions. Treat logs, screenshots and terminal text as private.

The plugin can focus terminals, send commands or digits, interrupt agents and open a Claude space. Inspect commands in imported profiles. A single selected Flow target receives the command without a confirmation step. The settings pages load a component script from `sdpi-components.dev`. Commands and skills can use the network and the permissions of the agent that receives them.

Report issues in the separate swarm skill to [rocalto/skills](https://github.com/rocalto/skills).
