import { describe, expect, it, vi } from "vitest";
import { type SettleDeps, settleThenSend } from "../src/core/send";
import type { AgentStatus } from "../src/core/types";

/** Deps whose status() walks through `statuses` (the first is read before any interrupt), repeating the last. */
function deps(statuses: Array<AgentStatus | undefined>, over: Partial<SettleDeps> = {}) {
	let i = 0;
	let slept = 0;
	const d = {
		interrupt: vi.fn(() => Promise.resolve()),
		status: vi.fn(() => statuses[Math.min(i++, statuses.length - 1)]),
		send: vi.fn((_text: string) => Promise.resolve()),
		sleep: vi.fn((ms: number) => {
			slept += ms;
			return Promise.resolve();
		}),
		...over,
	};
	return { d, slept: () => slept };
}

describe("settleThenSend", () => {
	it("interrupts a working agent and sends once it reports idle", async () => {
		const { d } = deps(["working", "working", "working", "idle"]);
		expect(await settleThenSend("go on", d)).toBe(true);
		expect(d.interrupt).toHaveBeenCalledTimes(1);
		// One read before the interrupt, then idle on the third poll.
		expect(d.status).toHaveBeenCalledTimes(4);
		expect(d.sleep).toHaveBeenCalledWith(250);
		expect(d.send).toHaveBeenCalledTimes(1);
		expect(d.send).toHaveBeenCalledWith("go on");
		expect(vi.mocked(d.interrupt).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(d.send).mock.invocationCallOrder[0]);
	});

	it("an agent already done is not interrupted and is sent to", async () => {
		const { d } = deps(["done"]);
		expect(await settleThenSend("x", d)).toBe(true);
		expect(d.interrupt).not.toHaveBeenCalled();
		expect(d.send).toHaveBeenCalledWith("x");
	});

	it("an agent already idle is not interrupted and is sent to", async () => {
		const { d } = deps(["idle"]);
		expect(await settleThenSend("x", d)).toBe(true);
		expect(d.interrupt).not.toHaveBeenCalled();
		expect(d.send).toHaveBeenCalledTimes(1);
	});

	it("gives up after 10 000 ms still working", async () => {
		const { d, slept } = deps(["working"]);
		expect(await settleThenSend("x", d)).toBe(false);
		expect(d.send).not.toHaveBeenCalled();
		expect(slept()).toBe(10_000);
	});

	it("honours timeoutMs and pollMs", async () => {
		const { d, slept } = deps(["working"], { timeoutMs: 1000, pollMs: 100 });
		expect(await settleThenSend("x", d)).toBe(false);
		expect(d.sleep).toHaveBeenCalledWith(100);
		expect(slept()).toBe(1000);
	});

	it("does not send when the agent turns blocked", async () => {
		const { d } = deps(["working", "working", "blocked", "idle"]);
		expect(await settleThenSend("x", d)).toBe(false);
		expect(d.send).not.toHaveBeenCalled();
	});

	it("does not send when the agent is gone", async () => {
		const { d } = deps(["working", undefined, "idle"]);
		expect(await settleThenSend("x", d)).toBe(false);
		expect(d.send).not.toHaveBeenCalled();
	});

	it("does nothing for an agent that is blocked or gone before it starts", async () => {
		for (const start of ["blocked", undefined] as const) {
			const { d } = deps([start, "idle"]);
			expect(await settleThenSend("x", d)).toBe(false);
			expect(d.interrupt).not.toHaveBeenCalled();
			expect(d.send).not.toHaveBeenCalled();
		}
	});

	it("does not send when interrupt rejects", async () => {
		const { d } = deps(["working", "idle"], { interrupt: vi.fn(() => Promise.reject(new Error("no"))) });
		expect(await settleThenSend("x", d)).toBe(false);
		expect(d.send).not.toHaveBeenCalled();
	});

	it("returns false when send rejects", async () => {
		const { d } = deps(["idle"], { send: vi.fn(() => Promise.reject(new Error("no"))) });
		expect(await settleThenSend("x", d)).toBe(false);
	});
});
