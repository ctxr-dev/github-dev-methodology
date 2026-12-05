import { EXIT } from "../core/output.mjs";
import { buildStatus } from "../core/status/build.mjs";
import { foreignOf, ownedOf, repoLabelOf } from "../core/status/entries.mjs";
import { statusLines } from "../core/status/lines.mjs";
import { pullServices } from "../core/status/services.mjs";
import { escapeRefused } from "../core/text-classes.mjs";
import { openKit, parseArgs, usageFailure } from "../core/worktrees/command.mjs";
import { listWorktrees } from "../core/worktrees/git.mjs";
import { repairAll } from "../core/worktrees/repair.mjs";

const USAGE = "calmer status [--json]";
export const meta = { description: "show which work needs you, which waits and which an agent holds", surfaces: ["claude", "omp", "codex"], needs: [], usage: USAGE, canary: { args: ["--bogus"] } };

export async function run(args, ctx) {
  const parsed = parseArgs(args, { switches: ["--json"] });
  if (parsed.problems.length > 0 || parsed.positional.length > 0) return usageFailure(...parsed.problems, `usage: ${USAGE}`);
  const opened = openKit(ctx);
  if (opened.failure !== undefined) return opened.failure;
  const { kit } = opened;
  const { repository } = kit;
  const repaired = (await repairAll(kit)).flatMap((item) => [...item.actions, ...item.alerts.map((alert) => `alert: ${alert}`)]);
  const trees = listWorktrees(kit.git, repository.root);
  const summaries = kit.chains.summary(repository.identity);
  const owned = ownedOf({ summaries, trees });
  const foreign = foreignOf({ trees, heads: summaries.map((summary) => summary.head), repository });
  const sources = pullServices({ ctx, kit, identity: repository.identity, wanted: owned.length > 0 });
  const repo = repoLabelOf(repository);
  const built = await buildStatus({ repo, owned, foreign, services: sources.services });
  const warnings = [...sources.warnings, ...built.warnings];
  const lines = [...statusLines({ repo, data: built.data, details: built.details, now: kit.now() }), ...repaired, ...warnings.map((warning) => escapeRefused(`warning: ${warning}`))];
  return { exit: EXIT.ok, lines, data: built.data, warnings };
}
