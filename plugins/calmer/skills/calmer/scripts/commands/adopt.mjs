import { adopt } from "../core/worktrees/adopt.mjs";
import { keyOf, openKit, parseArgs, usageFailure } from "../core/worktrees/command.mjs";

const USAGE = "calmer adopt <key> [--epoch <n>] [--confirm] [--path <worktree>]";
export const meta = { description: "take over a work key or a worktree without moving it", surfaces: "none", needs: [], usage: USAGE, canary: { args: [] } };

export async function run(args, ctx) {
  const parsed = parseArgs(args, { values: ["--epoch", "--path"], switches: ["--confirm"] });
  if (parsed.problems.length > 0) return usageFailure(...parsed.problems, `usage: ${USAGE}`);
  const epoch = parsed.options.epoch === undefined ? null : Number(parsed.options.epoch);
  if (epoch !== null && !Number.isInteger(epoch)) return usageFailure("calmer: --epoch needs a whole number");
  const opened = openKit(ctx);
  if (opened.failure) return opened.failure;
  const named = keyOf(parsed.positional[0], opened.kit);
  if (named.failure) return named.failure;
  return adopt(opened.kit, { key: named.key, epoch, confirm: parsed.options.confirm === true, path: parsed.options.path ?? null });
}
