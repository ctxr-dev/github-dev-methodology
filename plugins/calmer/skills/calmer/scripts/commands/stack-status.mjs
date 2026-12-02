import { wrapForge } from "../core/acceptance/untrusted.mjs";
import { EXIT } from "../core/output.mjs";
import { parsePullArgument } from "../core/reviewers/pull-ref.mjs";
import { parseArgs, usageFailure } from "../core/worktrees/command.mjs";

const titlesBlock = (stack) => wrapForge(`the pull requests of stack ${stack.number}`, stack.entries.filter((row) => row.number !== null).map((row) => ({ who: `#${row.number}`, association: "title", text: row.title })));

const withoutTitle = ({ title, ...rest }) => rest;

export function stackLines(read, number) {
  if (read.stack === null) return [`#${number} is not part of a stack`];
  const { stack, entry } = read;
  const where = entry === null ? `#${number} belongs to stack ${stack.number}` : `#${number} is entry ${entry.position} of ${stack.size} in stack ${stack.number}`;
  const rows = stack.entries.map((row) => `  ${row.position}. ${row.number === null ? "(a pull request you cannot read)" : `#${row.number}`} ${row.state}${row.draft ? ", draft" : ""}${row.number === number ? "  <- this one" : ""}`);
  const titles = stack.entries.some((row) => row.number !== null) ? titlesBlock(stack).split("\n") : [];
  return [`${where}, on ${stack.base}`, ...rows, ...titles, ...(stack.complete ? [] : ["  (more entries exist than this read shows)"])];
}

export function stackData(read) {
  if (read.stack === null) return { stack: null, entry: read.entry };
  const { stack, entry } = read;
  return { stack: { ...stack, entries: stack.entries.map(withoutTitle) }, entry, untrusted: titlesBlock(stack) };
}

const USAGE = "calmer stack status <pr> [--json]";
export const meta = { description: "show the stack a pull request belongs to, without changing anything", surfaces: "none", needs: ["github"], usage: USAGE, canary: { args: ["--bogus"] } };

export async function run(args, ctx) {
  const parsed = parseArgs(args, { switches: ["--json"] });
  if (parsed.problems.length > 0 || parsed.positional.length !== 1) return usageFailure(...parsed.problems, `usage: ${USAGE}`);
  if (!ctx.changeHost) return { exit: EXIT.ok, lines: ["this profile has no change host, so there are no stacks to show"], data: { stack: null } };
  const ref = parsePullArgument(parsed.positional[0], ctx.identity);
  if (ref === null) return usageFailure(`calmer: "${parsed.positional[0]}" is not a pull request`);
  try {
    const { stack } = await ctx.changeHost.snapshot(ref, { stack: true });
    return { exit: EXIT.ok, lines: stackLines(stack, ref.number), data: stackData(stack) };
  } catch (error) {
    return { exit: EXIT.error, lines: [`calmer: the stack could not be read: ${error.message}`], errors: [{ message: error.message }] };
  }
}
