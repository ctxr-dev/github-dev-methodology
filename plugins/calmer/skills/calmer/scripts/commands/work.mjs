import { briefFileOf } from "../core/worktrees/brief.mjs";
import { keyOf, openKit, parseArgs, usageFailure } from "../core/worktrees/command.mjs";
import { work } from "../core/worktrees/work.mjs";

const USAGE = "calmer work [<key>] [--branch <name>] [--base <ref>] [--type <t>] [--title <text>] [--brief-file <path>] [--confirm]";
export const meta = { description: "claim a work key and open its locked worktree", surfaces: ["claude", "omp", "codex"], needs: [], usage: USAGE, canary: { args: ["--bogus"] } };

export async function run(args, ctx) {
  const parsed = parseArgs(args, { values: ["--branch", "--base", "--brief-file", "--type", "--title"], switches: ["--confirm"] });
  if (parsed.problems.length > 0) return usageFailure(...parsed.problems, `usage: ${USAGE}`);
  const opened = openKit(ctx);
  if (opened.failure) return opened.failure;
  const named = parsed.positional[0] === undefined ? { key: null } : keyOf(parsed.positional[0], opened.kit);
  if (named.failure) return named.failure;
  if (named.key === null && parsed.options["brief-file"] !== undefined) return usageFailure("calmer: --brief-file needs a work key", `usage: ${USAGE}`);
  const brief = briefFileOf(parsed.options["brief-file"], ctx.cwd ?? ctx.runtime?.cwd ?? process.cwd());
  if (brief.problem !== undefined) return usageFailure(brief.problem);
  return work(opened.kit, { key: named.key, branch: parsed.options.branch ?? null, base: parsed.options.base ?? null, briefFile: brief.path, listed: opened.kit.config?.("worktrees.copy_list") ?? [], confirm: parsed.options.confirm === true, type: parsed.options.type ?? null, title: parsed.options.title ?? null });
}
