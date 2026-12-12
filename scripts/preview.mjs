// Use the production key renderer with fixed sample data and no Herdr connection.
import { writeFileSync } from "node:fs";
import { registerHooks } from "node:module";

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith(".") && !id.endsWith(".ts") ? id + ".ts" : id, context);
	},
});
const faces = await import("../src/core/faces.ts");
const { slotAssignment } = await import("../src/actions/render.ts");
const { isWaiting } = await import("../src/core/attention.ts");
hooks.deregister();

const sample = (label, status, props = {}) => ({
	label, status, kind: "claude", since: null, context: null, plan: null, ...props,
});
const agents = [
	sample("api", "blocked", { blockedKind: "question", since: 0 }),
	sample("deploy", "blocked", { blockedKind: "permission", since: 180000 }),
	sample("search", "working", { advisory: true, context: 84 }),
	sample("tests", "done", { kind: "codex" }),
	sample("web", "working", { focused: true, plan: { done: 3, total: 5 }, context: 48 }),
	sample("worker", "working", { kind: "codex" }),
	sample("docs", "idle"),
	sample("billing", "idle"),
	sample("mobile", "idle"),
];
const waiting = agents.filter(isWaiting);
const working = agents.filter(a => a.status === "working" && !isWaiting(a));
const board = [
	faces.nextFace(agents, true, 2),
	...slotAssignment(agents, 9).map(s => faces.slotFace(s.agent, s.overflow, true, 2, 240000)),
	faces.flowKeyFace(true), faces.swarmKeyFace(true, "/sample/office"), faces.tileFace("plan", "60%", true),
	faces.tileFace("waiting", String(waiting.length), true), faces.tileFace("working", String(working.length), true),
];
const answers = [
	faces.backFace(agents, true, 2), faces.questionInfoFace("api", "Storage"),
	faces.answerFace(1, "SQLite"), faces.answerFace(2, "Postgres"), faces.answerFace(3, "In memory"),
];

for (const [name, keys] of [["deck", board], ["answers", answers]]) {
	const height = 20 + keys.length / 5 * 160;
	const body = keys.map((key, i) => {
		const x = 18 + i % 5 * 160;
		const y = 18 + Math.floor(i / 5) * 160;
		return `<g transform="translate(${x} ${y})" clip-path="url(#key)">${key}</g>`;
	});
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 820 ${height}" width="820" height="${height}">
<defs><clipPath id="key"><rect width="144" height="144" rx="20"/></clipPath></defs>
<rect width="820" height="${height}" rx="30" fill="#06080C"/>
${body.join("\n")}
</svg>\n`;
	writeFileSync(new URL(`../docs/images/${name}.svg`, import.meta.url), svg);
}
