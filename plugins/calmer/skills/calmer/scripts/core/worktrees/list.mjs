import { homedir } from "node:os";
import { LeaseError, newRecord } from "../leases/record.mjs";
import { layoutDirs } from "./layout.mjs";
import { closedAlerts } from "./closed-alerts.mjs";
import { foreignTable, loadForeignRoots, resolveRoots } from "./foreign.mjs";
import { listWorktrees } from "./git.mjs";
import { stateRecord } from "./kit.mjs";
import { branchLabel } from "./names.mjs";
import { listPins } from "./pin.mjs";
import { VANISHED } from "./repair.mjs";
import { leaseForPath, real } from "./repository.mjs";

const inside = (path, dir) => real(path) === real(dir) || real(path).startsWith(`${real(dir)}/`);

async function recordBranch(kit, dir, head, observed) {
  const record = newRecord(stateRecord(kit, head, { state: "held", branch: observed, client: head.client, sessionId: head.session_id }));
  try {
    return (await kit.chains.append(dir, { head, record })).record ?? null;
  } catch (error) {
    if (error instanceof LeaseError) return null;
    throw error;
  }
}

async function leasedRow(kit, summary, trees, alerts) {
  const head = summary.head;
  const tree = trees.find((item) => real(item.path) === real(head.path)) ?? null;
  const observed = tree?.branch ?? head.branch;
  const changed = observed !== head.branch;
  const row = { key: summary.key, state: head.state, branch: observed, recordedBranch: head.branch, path: head.path, client: head.client, session: head.session_id, epoch: head.epoch, branchChanged: changed };
  if (head.state === "held" && tree === null) {
    const pin = head.branch === null ? undefined : listPins(kit.git, kit.repository.root, head.branch).at(-1);
    alerts.push(`${head.key}: ${VANISHED}${pin ? `; newest pin ${pin.ref}` : ""}`);
  }
  if (head.state === "held") alerts.push(...(await closedAlerts(kit, head)));
  if (!changed) return row;
  alerts.push(`${head.key}: branch changed: ${branchLabel(head.branch)} to ${branchLabel(observed)}`);
  const written = head.state === "held" ? await recordBranch(kit, summary.dir, head, observed) : null;
  return written === null ? row : { ...row, recordedBranch: written.branch, epoch: written.epoch };
}

async function remoteOnly(kit, trees, alerts) {
  if (typeof kit.evidence?.openPullsOfMine !== "function") return [];
  try {
    const local = new Set(trees.map((item) => item.branch).filter(Boolean));
    const mine = await kit.evidence.openPullsOfMine();
    return mine.filter((pull) => !local.has(pull.branch)).map((pull) => ({ branch: pull.branch, number: pull.number, title: pull.title ?? null }));
  } catch (error) {
    alerts.push(`remote-only pull requests of mine could not be listed: ${error.message}`);
    return [];
  }
}

export async function listAll(kit, { sizeOf } = {}) {
  const { repository: repo, git, chains } = kit;
  const account = kit.accountHome ?? homedir();
  const trees = listWorktrees(git, repo.root);
  const summaries = chains.summary(repo.identity);
  const heads = summaries.map((summary) => summary.head);
  const alerts = [];
  const leased = [];
  for (const summary of summaries.filter((item) => item.head !== null)) leased.push(await leasedRow(kit, summary, trees, alerts));
  const roots = resolveRoots({ roots: loadForeignRoots(), repoRoot: repo.mainRoot, accountHome: account, env: kit.env ?? {} });
  const unleased = trees.filter((item) => real(item.path) !== real(repo.mainRoot) && !item.bare && leaseForPath(heads, { path: item.path, commonDir: repo.commonDir }) === null);
  const layouts = layoutDirs(kit.home, repo.identity);
  const untracked = unleased.filter((item) => layouts.some((dir) => inside(item.path, dir))).map((item) => ({ path: item.path, branch: item.branch, detached: item.detached }));
  const foreign = foreignTable({ registered: trees, leasedPaths: heads.filter(Boolean).map((head) => head.path), mainRoot: repo.mainRoot, roots, sizeOf });
  const remote = await remoteOnly(kit, trees, alerts);
  return { leased, untracked, remote, foreign, alerts };
}

export function tableLines(table) {
  const lines = ["leased worktrees:"];
  for (const row of table.leased) lines.push(`  ${row.key} ${row.state} ${row.branch ?? "(detached)"} ${row.path} epoch ${row.epoch}`);
  lines.push("untracked worktrees:", ...table.untracked.map((row) => `  ${row.branch ?? "(detached)"} ${row.path}`));
  lines.push("remote-only pull requests of mine:", ...table.remote.map((row) => `  #${row.number} ${row.branch}`));
  lines.push("foreign worktrees:", ...table.foreign.map((row) => `  ${row.owner}${row.registered ? "" : " (not registered)"} ${row.path} ${row.size} bytes`));
  return [...lines, ...table.alerts.map((alert) => `alert: ${alert}`)];
}
