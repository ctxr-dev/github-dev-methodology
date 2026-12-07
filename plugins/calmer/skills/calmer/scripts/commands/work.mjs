import { EXIT } from "../core/output.mjs";
import { reviewQueueNotice, waitingLimitOf } from "../core/reviewers/review-queue.mjs";
import { buildStatus } from "../core/status/build.mjs";
import { ownedOf, repoLabelOf } from "../core/status/entries.mjs";
import { pullServices } from "../core/status/services.mjs";
import { briefFileOf } from "../core/worktrees/brief.mjs";
import { keyOf, openKit, parseArgs, usageFailure } from "../core/worktrees/command.mjs";
import { listWorktrees } from "../core/worktrees/git.mjs";
import { work } from "../core/worktrees/work.mjs";

const USAGE = "calmer work [<key>] [--branch <name>] [--base <ref>] [--type <t>] [--title <text>] [--brief-file <path>] [--confirm]";
export const meta = { description: "claim a work key and open its locked worktree", surfaces: ["claude", "omp", "codex"], needs: [], usage: USAGE, canary: { args: ["--bogus"] } };

async function waitingNotice(kit, ctx, started) {
  if (typeof kit.config !== "function" || waitingLimitOf(kit.config) === null) return null;
  const { repository } = kit;
  const summaries = kit.chains.summary(repository.identity);
  const startedKey = started.data?.lease?.key ?? null;
  const owned = ownedOf({ summaries, trees: listWorktrees(kit.git, repository.root) }).filter((entry) => entry.key !== startedKey);
  const sources = pullServices({ ctx, kit, identity: repository.identity, wanted: owned.length > 0 });
  const built = await buildStatus({ repo: repoLabelOf(repository), owned, foreign: [], services: sources.services });
  return reviewQueueNotice({ read: kit.config, waiting: built.data.needs_you.length });
}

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
  const started = await work(opened.kit, { key: named.key, branch: parsed.options.branch ?? null, base: parsed.options.base ?? null, briefFile: brief.path, listed: opened.kit.config?.("worktrees.copy_list") ?? [], confirm: parsed.options.confirm === true, type: parsed.options.type ?? null, title: parsed.options.title ?? null });
  if (started.exit !== EXIT.ok || started.data?.reused === true) return started;
  const notice = await waitingNotice(opened.kit, ctx, started);
  return notice === null ? started : { ...started, lines: [notice, ...started.lines] };
}
