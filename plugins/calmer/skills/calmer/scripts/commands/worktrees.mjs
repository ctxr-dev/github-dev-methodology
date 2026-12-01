import { EXIT } from "../core/output.mjs";
import { canonicalKey, keyFromBranch } from "../core/work-key.mjs";
import { openKit, parseArgs, usageFailure } from "../core/worktrees/command.mjs";
import { listAll, tableLines } from "../core/worktrees/list.mjs";
import { folderOf } from "../core/worktrees/names.mjs";
import { repairAll, repairKey } from "../core/worktrees/repair.mjs";
import { work } from "../core/worktrees/work.mjs";

const USAGE = "calmer worktrees add <branch> [--key <key>] [--base <ref>] | list | repair [<key>]";
export const meta = { description: "add, list and repair worktrees", surfaces: "none", needs: [], usage: USAGE, canary: { args: [] } };

async function add(kit, parsed) {
  const branch = parsed.positional[1];
  const key = parsed.options.key === undefined ? (keyFromBranch(branch, kit.keyPattern)?.key ?? canonicalKey(folderOf(branch))) : canonicalKey(parsed.options.key);
  return work(kit, { key, branch, base: parsed.options.base ?? null, listed: kit.config?.("worktrees.copy_list") ?? [] });
}

async function repair(kit, parsed) {
  const results = parsed.positional[1] === undefined ? await repairAll(kit) : [await repairKey(kit, canonicalKey(parsed.positional[1]))];
  const lines = results.flatMap((item) => [...item.actions, ...item.alerts.map((alert) => `alert: ${alert}`), ...item.untracked.map((path) => `untracked: ${path}`)]);
  return { exit: EXIT.ok, lines: lines.length > 0 ? lines : ["nothing to repair"], data: { results } };
}

export async function run(args, ctx) {
  const parsed = parseArgs(args, { values: ["--key", "--base"] });
  const [action] = parsed.positional;
  const known = ["add", "list", "repair"].includes(action);
  if (parsed.problems.length > 0 || !known || (action === "add" && parsed.positional[1] === undefined)) return usageFailure(...parsed.problems, `usage: ${USAGE}`);
  const opened = openKit(ctx);
  if (opened.failure) return opened.failure;
  if (action === "add") return add(opened.kit, parsed);
  if (action === "repair") return repair(opened.kit, parsed);
  const table = await listAll(opened.kit);
  return { exit: EXIT.ok, lines: tableLines(table), data: table };
}
