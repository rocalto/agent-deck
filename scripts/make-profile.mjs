// Generates the default 15-key "Agent Deck" profile as a .streamDeckProfile (zip of a V3 .sdProfile folder).
// Usage: node scripts/make-profile.mjs  → dev.agentdeck.sdPlugin/profiles/Agent Deck.streamDeckProfile
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import url from "node:url";

const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), "..");
const pluginDir = path.join(root, "dev.agentdeck.sdPlugin");
const version = JSON.parse(fs.readFileSync(path.join(pluginDir, "manifest.json"), "utf8")).Version;

// Fixed ids so re-importing replaces rather than duplicates where Stream Deck allows it.
const PROFILE_ID = "A6E1D5C0-7A3B-4C1E-9D2F-0A9E5B7C1D01";
const DEFAULT_PAGE_ID = "A6E1D5C0-7A3B-4C1E-9D2F-0A9E5B7C1D02";
const PAGE_ID = "A6E1D5C0-7A3B-4C1E-9D2F-0A9E5B7C1D03";
const DEVICE_MODEL = "20GBA9901"; // Stream Deck MK.2 (15 keys), the model the profile is tested on; see README

const plugin = { Name: "Agent Deck", UUID: "dev.agentdeck", Version: version };

function key(uuid, name, settings, n) {
	return {
		ActionID: `A6E1D5C0-7A3B-4C1E-9D2F-${String(n).padStart(12, "0")}`,
		LinkedTitle: true,
		Name: name,
		Plugin: plugin,
		Resources: null,
		Settings: settings,
		State: 0,
		States: [{}],
		UUID: uuid,
	};
}

// Coordinates are "column,row" on the 5×3 grid.
const actions = { "0,0": key("dev.agentdeck.next", "Next waiting agent", {}, 1) };
for (let slot = 1; slot <= 9; slot++) {
	const pos = slot; // key index 1..9 after "Next"
	actions[`${pos % 5},${Math.floor(pos / 5)}`] = key("dev.agentdeck.slot", "Agent slot", { slot }, 1 + slot);
}
// Row 3: Flow, Swarm, then the Plan, Waiting and Working tiles, on action ids 11–15 as before.
actions["0,2"] = key("dev.agentdeck.flow", "Flow", {}, 11);
actions["1,2"] = key("dev.agentdeck.swarm", "Swarm", {}, 12);
["plan", "waiting", "working"].forEach((kind, i) => {
	actions[`${2 + i},2`] = key("dev.agentdeck.tile", "Tile", { kind }, 13 + i);
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "agentdeck-profile-"));
const sd = path.join(tmp, `${PROFILE_ID}.sdProfile`);
const write = (p, obj) => {
	fs.mkdirSync(path.dirname(p), { recursive: true });
	fs.writeFileSync(p, JSON.stringify(obj));
};
write(path.join(sd, "manifest.json"), {
	Device: { Model: DEVICE_MODEL, UUID: "" },
	Name: "Agent Deck",
	Pages: { Current: PAGE_ID.toLowerCase(), Default: DEFAULT_PAGE_ID.toLowerCase(), Pages: [PAGE_ID.toLowerCase()] },
	Version: "3.0",
});
write(path.join(sd, "Profiles", DEFAULT_PAGE_ID, "manifest.json"), { Controllers: [{ Actions: null, Type: "Keypad" }], Icon: "", Name: "" });
write(path.join(sd, "Profiles", PAGE_ID, "manifest.json"), { Controllers: [{ Actions: actions, Type: "Keypad" }], Icon: "", Name: "" });
fs.mkdirSync(path.join(sd, "Profiles", DEFAULT_PAGE_ID, "Images"), { recursive: true });
fs.mkdirSync(path.join(sd, "Profiles", PAGE_ID, "Images"), { recursive: true });

const outDir = path.join(pluginDir, "profiles");
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, "Agent Deck.streamDeckProfile");
fs.rmSync(out, { force: true });
execFileSync("zip", ["-qr", "-X", out, `${PROFILE_ID}.sdProfile`], { cwd: tmp });
fs.rmSync(tmp, { recursive: true, force: true });
console.log(out);
