export const PLAN_REPORT_SENTENCE =
	'Report progress as you go: once you know how many steps the work has, and after each step you finish, run `herdr-core label "$HC_TERMINAL_ID" deck.plan=<done>/<total>` (start with 0/<total>).';

/** Commands whose agent works through a plan and so can report it. */
const PLAN_COMMANDS = new Set(["/mattpocock-skills:implement", "/mattpocock-skills:tdd"]);

/** Appends the sentence to implement and tdd commands; other commands are returned unchanged. */
export function withPlanReport(command: string): string {
	if (!PLAN_COMMANDS.has(command.split(/\s/, 1)[0])) return command;
	if (command.endsWith(PLAN_REPORT_SENTENCE)) return command;
	return `${command} ${PLAN_REPORT_SENTENCE}`;
}
