import { applyCleanup, previewCleanup } from "../core/worktrees/cleanup.mjs";
import { openKit, parseArgs, usageFailure } from "../core/worktrees/command.mjs";

const USAGE = "calmer cleanup [--only worktrees|state] [--apply <preview-id>]";
export const meta = { description: "preview and remove merged worktrees and old lease state", surfaces: ["claude", "omp", "codex"], needs: [], usage: USAGE, canary: { args: ["--only", "nothing"] } };

export async function run(args, ctx) {
  const parsed = parseArgs(args, { values: ["--only", "--apply"] });
  if (parsed.problems.length > 0 || parsed.positional.length > 0) return usageFailure(...parsed.problems, `usage: ${USAGE}`);
  const only = parsed.options.only ?? null;
  if (only !== null && only !== "worktrees" && only !== "state") return usageFailure("calmer: --only takes worktrees or state", `usage: ${USAGE}`);
  const opened = openKit(ctx);
  if (opened.failure) return opened.failure;
  return parsed.options.apply === undefined ? previewCleanup(opened.kit, { only }) : applyCleanup(opened.kit, { id: parsed.options.apply });
}
