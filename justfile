plugin := "dev.agentdeck"
bin := plugin + ".sdPlugin/bin/plugin.js"
plugins_dir := env_var("HOME") / "Library/Application Support/com.elgato.StreamDeck/Plugins"

default:
    @just --list

# Build the plugin, link it into Stream Deck if needed, and restart its process so the new build runs
install: build link restart

# Pull, install dependencies, then build and restart
update:
    git pull
    npm install
    just install

build:
    npm run build

# Link the plugin into Stream Deck. Skipped when already linked; needed on first setup and after Stream Deck resets its plugins folder
link:
    #!/usr/bin/env bash
    set -euo pipefail
    [ -e "{{plugins_dir}}/{{plugin}}.sdPlugin" ] && exit 0
    npx streamdeck link {{plugin}}.sdPlugin
    # Stream Deck does not load a newly linked plugin by itself; this makes it (unlike restarting an already loaded one)
    npx streamdeck restart {{plugin}}

# `streamdeck restart` does not restart the process here (developer mode off), so kill it and let Stream Deck respawn it
restart:
    -pkill -f {{bin}}
    @for i in 1 2 3 4 5 6 7 8 9 10; do pgrep -f {{bin}} >/dev/null && break; sleep 1; done
    @just status

# Show the running plugin process and when it started
status:
    @ps -axo pid,lstart,command | grep '{{bin}}' | grep -v grep | cut -c1-90 || echo "plugin not running, check the Stream Deck app"

# Stream Deck app log, followed
logs:
    tail -f "$HOME/Library/Logs/ElgatoStreamDeck/StreamDeck.log"

# Rebuild on change
watch:
    npm run watch

test:
    npm test

typecheck:
    npm run typecheck

# Run typecheck and tests
check: typecheck test

# Regenerate the bundled default profile
profile:
    npm run profile
