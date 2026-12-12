import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const manifest = JSON.parse(readFileSync(new URL("../dev.agentdeck.sdPlugin/manifest.json", import.meta.url), "utf8"));

describe("shipped plugin manifest", () => {
	it("does not open a Node debugger", () => {
		expect(manifest.Nodejs.Debug).toBeUndefined();
	});

	it("offers the profile without switching the deck to it on install", () => {
		expect(manifest.Profiles).toHaveLength(1);
		expect(manifest.Profiles[0].DontAutoSwitchWhenInstalled).toBe(true);
	});

	it("describes the Next key as counting blocked, then finished, agents", () => {
		const next = manifest.Actions.find((a: { UUID: string }) => a.UUID === "dev.agentdeck.next");
		expect(next.Tooltip).toMatch(/blocked/i);
		expect(next.Tooltip).toMatch(/finished/i);
	});

	const find = (uuid: string) => manifest.Actions.find((a: { UUID: string }) => a.UUID === uuid);

	it("has five actions: next, slot, flow, swarm and tile", () => {
		expect(manifest.Actions.map((a: { UUID: string }) => a.UUID)).toEqual(["dev.agentdeck.next", "dev.agentdeck.slot", "dev.agentdeck.flow", "dev.agentdeck.swarm", "dev.agentdeck.tile"]);
	});

	it("names the flow key Flow and describes its menu", () => {
		const flow = find("dev.agentdeck.flow");
		expect(flow.Name).toBe("Flow");
		expect(flow.Tooltip).toMatch(/menu/i);
		expect(flow.PropertyInspectorPath).toBe("ui/flow.html");
	});

	it("has a Swarm key and a tile key with its settings page", () => {
		const swarm = find("dev.agentdeck.swarm");
		expect(swarm.Icon).toBe("imgs/actions/icon");
		expect(swarm.States[0].Image).toBe("imgs/actions/key");
		const tile = find("dev.agentdeck.tile");
		expect(tile.Icon).toBe("imgs/actions/icon");
		expect(tile.States[0].Image).toBe("imgs/actions/key");
		expect(tile.PropertyInspectorPath).toBe("ui/tile.html");
	});

	it("points every settings page at a file that exists", () => {
		for (const a of manifest.Actions) {
			if (a.PropertyInspectorPath) expect(existsSync(new URL(`../dev.agentdeck.sdPlugin/${a.PropertyInspectorPath}`, import.meta.url))).toBe(true);
		}
	});
});
