import { keyOf, openKit, parseArgs, usageFailure } from "../core/worktrees/command.mjs";
import { release } from "../core/worktrees/work.mjs";

const USAGE = "calmer release <key>";
export const meta = { description: "hand a work key back and unlock its worktree", surfaces: ["claude", "omp", "codex"], needs: [], usage: USAGE, canary: { args: [] } };

export async function run(args, ctx) {
  const parsed = parseArgs(args, {});
  if (parsed.problems.length > 0) return usageFailure(...parsed.problems, `usage: ${USAGE}`);
  const named = keyOf(parsed.positional[0], ctx);
  if (named.failure) return named.failure;
  const opened = openKit(ctx);
  return opened.failure ?? release(opened.kit, { key: named.key });
}
