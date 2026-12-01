import { keyOf, openKit, parseArgs, usageFailure } from "../core/worktrees/command.mjs";
import { release } from "../core/worktrees/work.mjs";

const USAGE = "calmer release <key>";
export const meta = { summary: "hand a work key back and unlock its worktree", usage: USAGE, canary: { args: [] } };

export async function run(args, ctx) {
  const parsed = parseArgs(args, {});
  if (parsed.problems.length > 0) return usageFailure(...parsed.problems, `usage: ${USAGE}`);
  const opened = openKit(ctx, USAGE);
  if (opened.failure) return opened.failure;
  const named = keyOf(parsed.positional[0], opened.kit);
  return named.failure ?? release(opened.kit, { key: named.key });
}
