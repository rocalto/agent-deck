# Contributing to Agent Deck

Use Node.js 24 or later. Run these commands in the repository root. The tests use sample data and need no hardware.

```sh
npm ci
npm run check
npm run preview
```

## Test a change

For a new integration, follow the [provider contract](docs/providers.md#add-a-provider). With tmux installed, run `AGENT_DECK_TEST_TMUX=1 npm test` to include the isolated server test. The default suite skips that test.

Add a regression test under `test/`. For key changes, run `npm run preview` and review both images in `docs/images/` at a key width of 72 pixels. Commit the updated previews. For layout changes, run `npm run profile` with the zip utility installed. Check the settings in the bundled profile.

For development on macOS, follow the [installation prerequisites](README.md#install-on-macos). With [just](https://github.com/casey/just), run `just install` to build, link the plugin and restart its process. This stops the running Agent Deck plugin. Stream Deck starts it again. Use `just status` to check the start time and `just logs` for the app log. An existing plugin directory skips linking. Check which copy Stream Deck loads before testing.

Without just, run `npm run build` and then `npx streamdeck link dev.agentdeck.sdPlugin` once. Restart Stream Deck after a rebuild. Use `npm run watch` for rebuilds during development. Leave the Node debugger off in the shipped manifest.

## Submit a change

Open an issue before a large change. Keep each pull request to one change. State what you tested and which [hardware checks](docs/testing.md) you ran. Update the README or command guide when controls change. Use Conventional Commits such as `fix: keep More in slot nine`.

Use fictional names and paths in examples. Remove private terminal output, email addresses and credentials before sharing logs. Follow [the security policy](SECURITY.md) for vulnerabilities.

Contributions use the [MIT License](LICENSE).
