# Agent providers

Agent Deck starts one provider when Stream Deck loads the plugin. Without a configuration file it starts Herdr. Restart Stream Deck after you change the file. An unknown provider or invalid file stops startup. Check the plugin log for a configuration error.

## Use tmux

This experimental integration works without Herdr. It monitors one session on the default tmux server. Agent Deck looks for tmux in `/opt/homebrew/bin`, `/usr/local/bin` and `/usr/bin`. Use a session name with letters, numbers, underscores or internal hyphens.

1. Create a session with `tmux new-session -s agents` or attach to an existing one.
2. Create the directory with `mkdir -p ~/.config/agent-deck`. Save the following JSON in `~/.config/agent-deck/provider.json`. Replace `agents` with your session name.
3. Restart Stream Deck.

```json
{"provider":"tmux","session":"agents"}
```

Inside a pane, set a state and a short label. A shell hook can run the same command whenever your agent changes state.

```sh
tmux set-option -p -t "$TMUX_PANE" @agent-deck "working api"
```

Use `working`, `blocked`, `done` or `idle` followed by a space and a label of up to 80 characters. To remove the pane from the deck, run:

```sh
tmux set-option -pu -t "$TMUX_PANE" @agent-deck
```

Agent Deck checks every three seconds. It reads tags without inspecting prompts or guessing the state of a running process. Untagged panes stay off the deck. An empty board means the session has no valid tags. A slashed circle means the session or executable is unavailable.

Press a key to select the window and pane in that session. The terminal app stays where it is on macOS. Focus means the active pane in an attached session, even if the terminal window is behind another app. A selected finished pane counts as seen. Use Waiting, Working and More to browse. Herdr commands, questions, project plans and context warnings are unavailable.

To switch back, save `{"provider":"herdr"}` in the file and restart Stream Deck.

## Add a provider

Implement [AgentProvider](../src/providers/provider.ts) and register its factory in [selectProvider](../src/providers/index.ts). Register only named factories. The configuration file cannot load arbitrary modules or commands.

1. Start discovery in `start`. Publish a complete [SnapshotInput](../src/core/store.ts) with stable terminal IDs and current focus targets. Exclude unrelated sessions. Use empty tab and workspace lists if labels come directly from the provider.
2. Set `store.online` after the first successful read. Set it to false when the source disconnects. Cancel timers and ignore late reads after `stop`.
3. Implement `focus` and `refresh`. Check that the drawn target still belongs to the selected source before acting. Never use a display label as an address.
4. Omit unavailable controls. Flow needs both an eligibility check and a sender. The menu checks eligibility again before each send. Keep provider command formatting in the sender. The question reader and split commands currently assume Claude menus and skills. A provider with a different question format needs a separate parser before it can opt in.
5. Test offline recovery, stale selections and unsupported actions in [the provider tests](../test/providers.test.ts). Verify that selecting the new provider starts no Herdr subprocesses.

A direct Claude Code, Codex or OpenCode integration needs a reliable source for both session identity and focus. An agent name alone cannot identify a terminal. Keep command support off until the integration can verify the destination.
