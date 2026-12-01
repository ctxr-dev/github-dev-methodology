import { keyOf, openKit, parseArgs, usageFailure } from "../core/worktrees/command.mjs";
import { work } from "../core/worktrees/work.mjs";

const USAGE = "calmer work [<key>] [--branch <name>] [--base <ref>]";
export const meta = { summary: "claim a work key and open its locked worktree", usage: USAGE, canary: { args: ["--bogus"] } };

export async function run(args, ctx) {
  const parsed = parseArgs(args, { values: ["--branch", "--base"] });
  if (parsed.problems.length > 0) return usageFailure(...parsed.problems, `usage: ${USAGE}`);
  const named = parsed.positional[0] === undefined ? { key: null } : keyOf(parsed.positional[0], ctx);
  if (named.failure) return named.failure;
  const opened = openKit(ctx);
  if (opened.failure) return opened.failure;
  return work(opened.kit, { key: named.key, branch: parsed.options.branch ?? null, base: parsed.options.base ?? null, listed: opened.kit.config?.("worktrees.copy_list") ?? [] });
}
