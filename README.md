# Agent Deck

Agent Deck puts coding agents on a 15-key Elgato Stream Deck. Press a key to focus a terminal. Press Next to find the agent that has waited longest in the highest priority group.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/deck.svg">
  <img src="docs/images/agent-deck.webp" width="720" alt="Agent Deck for Elgato Stream Deck. In this simulation, api resumes work after a Postgres selection. The deploy agent still needs permission.">
</picture>

[Download the macOS preview](https://github.com/rocalto/agent-deck/releases/tag/v0.1.0) · [Choose a provider](#choose-a-provider) · [Install](#install-on-macos)

**Why does Next say 2 when Waiting says 4?** In this example, `api` has a question and `deploy` needs permission. Next counts those two first. Waiting also counts the context warning on `search` and the unseen result on `tests`.

This project continues [Rocalto Office for Herdr](https://github.com/rocalto/herdr-office) on physical keys. Agent Deck counts agents only. Office can also count pull requests. Office is optional.

## Choose a provider

| Provider | What appears on the deck | What the keys can do |
| --- | --- | --- |
| Herdr, the default | Live agents, projects and available plan or context data | Focus terminals, answer supported Claude questions and use Claude commands |
| [tmux](docs/providers.md#use-tmux), experimental | Panes you tag in one named session | Select panes and browse the two queues without Herdr |

The plugin uses one provider at a time. The preview shows Herdr. A Codex label means Herdr reported a Codex agent. Direct Codex and OpenCode connections are not available.

## Install on macOS

You need macOS 12 or later and Stream Deck 7.1 or later. For the default provider, install Herdr.app in `/Applications` or `~/Applications`. Check that Herdr Core exists at `~/.local/bin/herdr-core`.

1. Start your provider and Stream Deck. Open the `dev.agentdeck.streamDeckPlugin` installer if you have it. To build it from this checkout, use Node.js 24 or later and run the commands below.
2. Select **Agent Deck** in the Stream Deck profile list. If it is missing, open [the bundled profile](dev.agentdeck.sdPlugin/profiles/Agent%20Deck.streamDeckProfile) in Stream Deck.
3. Start a coding agent in Herdr or tag a tmux pane. Press its slot to check focus.

```sh
npm ci
npm run pack
open dist/dev.agentdeck.streamDeckPlugin
```

The profile targets the Stream Deck MK.2, model `20GBA9901`. For other models, drag actions from the Agent Deck category. Assign each slot its number and each Tile its setting. Back and the answer menus use the same positions as Next and the nine slots.

```text
 Next     Slot 1   Slot 2   Slot 3    Slot 4
 Slot 5   Slot 6   Slot 7   Slot 8    Slot 9
 Flow     Swarm    Plan     Waiting   Working
```

Existing Evals and Goals keys become Waiting and Working. If your profile still has five Flow keys, import the new profile or replace the last four keys by hand.

## Read the keys

The following controls describe Herdr. In tmux mode, Flow and Swarm stay dim, Plan has no data and an agent press only selects its pane.

| What you see | What a press does |
| --- | --- |
| Red ring with a question mark, lock or exclamation point | Opens a question, a permission request or another block in Herdr. |
| Violet fork | Opens the context decision. You can keep going, hand off or split the remaining work. |
| Amber check | Opens a finished turn. Visiting the tab also clears the amber key. |
| Blue spinner or grey dot | Opens a working or idle agent. A grey question mark means Herdr reported an unknown state. |
| Next with Blocked, Context or Done | Opens the oldest agent in the first group with a count. A green dot means nobody needs you. |
| More with a count | Shows agents beyond the first eight. Press the ninth slot to cycle through the list. |
| Waiting with an hourglass | Lists every blocked agent, context warning and unseen result across projects. |
| Working with a terminal prompt | Lists active agents across projects. Agents with context warnings appear under Waiting. |
| Plan with a checklist | Opens the focused project's agents. The percentage counts completed steps across reported plans. A dash means no plan data. |
| Flow with a paper plane | Opens commands for idle or finished Claude agents. A command goes to a single selected agent immediately. Multiple targets require confirmation. |
| Swarm with linked nodes | Opens a Claude space for the last focused repository and requests issue triage through the optional Rocalto swarm skill. |
| Slashed circle | Check Herdr Core or the configured tmux session. The plugin retries the connection. |

The white frame marks the visible agent. The top corners show the agent type for agents other than Claude and the wait time after one minute. The green bottom bar shows plan progress. The right bar shows Claude context use and turns white at 60%.

List entries focus the terminal and close the list. Use Next or a board slot to open answers or context decisions. Back leaves a page. Pages time out after 30 seconds without a press.

## Answer a Claude question

![Back, the api agent and three numbered storage choices on the first row.](docs/images/answers.svg)

Press a red question key. If Agent Deck recognises a numbered Claude menu, the first slot identifies the agent and up to eight choices appear beside it. Read the full question in Herdr. Pressing a choice sends its digit. The plugin reads the options again before sending. If they changed, it refreshes the choices. Use the keyboard for multiple selections, custom text and permission prompts.

## Herdr commands and local data

Start with a custom Flow command such as `summary = Summarize the current changes without editing files.` Enter it in the Flow key settings. The defaults require Matt Pocock's Claude skills. Handoff and Split interrupt a running agent before sending their commands. Swarm requires the separate Rocalto skill. [Read the command guide](docs/guide.md) for setup and thresholds.

Flow dims when no Claude agent can receive a command. Swarm dims until you focus a project. The name above its icon identifies the repository. Agent Deck keeps the last focused project when you switch to a shell outside a repository. Check the project before pressing Swarm. The plugin reads Herdr events and terminal contents. For context usage it reads Claude session files and transcripts. [Review data access and security reporting](SECURITY.md).

## Development

Run `npm ci` and `npm run check` to typecheck, test and build without a deck. See [Contributing](CONTRIBUTING.md) for local installation, [hardware checks](docs/testing.md) for the physical deck and [LICENSE](LICENSE) for the MIT terms.
