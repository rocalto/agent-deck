# Agent Deck controls

## Sending a command

Press Flow. If no Claude agent is idle or done, the key flashes an alert and nothing opens.

**The fast path.** When Herdr.app is showing an idle or done Claude agent, the menu opens with that agent already picked. The slot keys list the commands, and the Flow key reads `→` and the agent's name. Press a command and it is sent at once. The page closes and the command key flashes OK. That makes two presses from the board to a sent command. When the agent last got a command from this deck, the one after it in the list has a white border.

**Several agents.** When Herdr.app is showing anything else, the menu opens on the agents. The slot keys show every agent in attention order. Idle and done Claude agents can be picked; the others are dimmed and do nothing. Press an agent to pick it, and it turns blue with a check; press it again to drop it. The Flow key counts the agents you picked and shows an arrow once there is at least one. Press it to move on to the commands. From the commands, press Flow to go back to the agents.

**Confirm.** With two or more agents picked, a command does not go out at once. The first slot key shows the command, the next keys show the agents it goes to, and the Flow key turns green and reads Confirm. Press Confirm to send. Every agent is checked again first. If one has started working or gone, it is dropped, the key flashes an alert, and nothing is sent. Each agent is checked once more at the moment its command goes out. An agent the send failed for turns red, and the menu stays open on those agents so you can try again.

The menu only sends to a Claude agent that is idle or done. An `implement` or `tdd` command goes out with one more sentence, which asks the agent to report its plan with `herdr-core label "$HC_TERMINAL_ID" deck.plan=<done>/<total>`. That label drives the plan bar and the Plan tile.

**Back and closing.** While the menu is open, the Next key is Back. From Confirm, Back returns to the commands. From the commands, it returns to the agents if the menu showed them, and otherwise closes the menu. From the agents it closes the menu. The menu also closes after a command is sent and after 30 seconds without a press. A list longer than nine keys ends in a "more" key that shows the next page. Swarm, Plan, Waiting and Working are blank and do nothing while the menu is open.

### The command list

Set the Flow key's commands in its settings, one per line as `label = command`:

```
grill = /mattpocock-skills:grill-with-docs
review = /mattpocock-skills:code-review
```

The label is what the key shows, and the command is what is typed into the agent. A line without both sides is skipped. With no valid line the key uses the default list: grill, spec, tickets, implement, tdd, review, pr, handoff and retro, each the Matt Pocock skill of that name (`to-spec`, `to-tickets`, `grill-with-docs` and `code-review` for the four whose names differ).

## The Plan tile and the Project page

The focused project is the main git repository of the agent Herdr.app is showing, found from the agent's working directory. An agent in a linked worktree belongs to the main repository the worktree was made from, so all worktrees of one repository are one project. When Herdr.app shows a pane with no project, such as a plain shell or an agent outside any repository, the focused project stays the last one it had. Before any agent with a project has been shown, there is none.

The Plan tile adds up the plan steps done and in total across the focused project's agents that report a plan, and shows the share done as a whole percentage, rounded down, so it reads 100% only when every step is done. With no focused project, or no agent in it that reports a plan, it shows a dash.

Press the Plan tile to open the Project page. The slot keys show the project's agents in attention order, drawn like the board. Press one to jump to it, and the page closes; the page never opens the decision page. The Plan tile keeps its value on the page, and the other bottom keys are blank. Back, or 30 seconds without a press, closes it. With no focused project, the Plan tile flashes an alert instead.

## Deciding on the deck

A working Claude agent turns violet when it has used 80% of its context and has done less than 70% of its plan, or reports no plan. Press its key, or press Next when it is the first agent waiting. Herdr.app comes forward on the agent, and the deck shows its decision page:

```
[ Back ] [web 84%] [Handoff] [ Split ] [Keep going]
```

- The first slot key shows the agent's name, its context use and its plan bar. Pressing it does nothing.
- **Handoff** sends `/mattpocock-skills:handoff`.
- **Split** sends `/mattpocock-skills:to-tickets` with a sentence that limits it to the work not done yet.
- **Keep going** closes the page and leaves the agent working.

The agent is working when the page opens, so Handoff and Split first interrupt it, wait up to 10 seconds for it to report idle or done, and only then send. While it waits, the pressed key reads "Sending", the other two go blank, and further presses on the page are ignored until the send finishes. If it does not settle, or it stops on a question, the key flashes an alert and nothing is sent. The page stays open so you can try again or press Back.

While the page is open, the Next key is Back. It keeps the Next key's colour and count, so a new blocked agent still shows. The bottom-row keys go blank and do nothing. The page closes on Back, after Handoff, Split or Keep going, and after 30 seconds without a press. Back and the timeout change nothing: the agent stays violet on the board.

After Keep going the agent turns violet once more when its context reaches 92%. A second Keep going silences it. Handoff or Split silences it at once. A silenced agent can turn violet again only after its context falls below 80%, for example in a new session. The plugin keeps this in memory, so after a restart every agent can turn violet again.

Set the thresholds in the Next key's settings, each a percentage from 1 to 100:

- **Advise at %** (default 80): the context use at which an agent turns violet.
- **Plan below %** (default 70): an agent that has done this share of its plan or more does not turn violet.
- **Final at %** (default 92): the context use at which an agent you told to keep going turns violet once more.

## The swarm skill

The swarm skill lives in [rocalto/skills](https://github.com/rocalto/skills), as part of the `rocalto-skills` Claude Code plugin. Install it with:

```bash
claude plugin marketplace add rocalto/skills
claude plugin install rocalto-skills@rocalto
```

Then press the deck's Swarm key with a project focused, or type `/rocalto-skills:swarm --plan` in a Claude agent in a Herdr tab, to have it pick the issues and ask before it starts. To choose the issues yourself, type `/rocalto-skills:swarm 41 42 43`.
