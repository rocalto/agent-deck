# Testing on a Stream Deck

Use a test repository and disposable sessions. Stopping Herdr Core affects other sessions. Skip the restart check if those sessions are in use.

## Manual verification

1. Stop Herdr Core with `herdr-core server stop`. Every key shows the slashed circle. Start Herdr.app again, and the keys recover within about 10 seconds.
2. In Herdr.app, open two tabs that run `claude`, for example `api` and `web`. Ask `api` something that makes Claude ask you a question. Its slot turns red and the Next key shows 1. Switch to another tab and press Next. Herdr.app comes forward on `api`.
3. Let `web` finish a turn while another tab is showing. Its slot turns amber. Switch to the `web` tab, and the amber clears within about 2 seconds. Then let `web` finish another turn while its own tab is showing. Its slot goes dark with a grey dot, and the Next key does not count it.
4. Give `web` a long task. Its slot shows the spinning arc until the task ends.
5. With `web` showing and idle, press Flow. The slot keys list the commands and the Flow key reads `→ web`. Press `review`. The command arrives in `web`, the page closes and the `review` key flashes OK.
6. With `api` and `web` both idle, show a plain shell tab and press Flow. The slot keys list the agents. Pick `api` and `web`, press Flow, then press `implement`. The Flow key turns green and reads Confirm. Press it. The command arrives in both agents with the plan sentence after it, and the page closes. Once `web` reports its first step, its slot shows a green bar along the bottom edge that grows as steps finish.
7. Show `web` again. The Plan tile shows the share of steps done across the agents in `web`'s repository, and it rises as steps finish. Press it. The Project page lists that repository's agents. Press `web` to jump to it.
8. Work in `api` until its gauge passes 80%, with no plan or less than 70% of one done. Its slot turns violet and the Next key shows violet with 1. Press the slot. The deck shows the decision page. Press Handoff. `api` stops, and once it reports idle the handoff command arrives in it. The page closes and the slot stops being violet.
9. Open a numbered Claude question. Press its slot and choose an answer. Check that only that digit reaches the correct tab. Repeat with a permission request and verify that the deck opens no answers.
10. Open 14 agents. Check that the last slot shows +6. Press More and check that six agents appear. Press slot nine to return to the first eight.
11. Compare Next with Waiting when one agent needs permission and another has finished unseen. Next should show one blocked agent. Waiting should list both. Verify that Working excludes violet agents.
12. With the optional swarm skill installed, press Swarm in a test repository. Verify the folder and the proposed issues before you approve any work.
