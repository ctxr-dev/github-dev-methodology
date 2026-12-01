import { homedir } from "node:os";
import { worktreesDir } from "../paths.mjs";
import { foreignTable, loadForeignRoots, resolveRoots } from "./foreign.mjs";
import { listWorktrees } from "./git.mjs";
import { listPins } from "./pin.mjs";
import { VANISHED } from "./repair.mjs";
import { leaseForPath, real } from "./repository.mjs";

const inside = (path, dir) => real(path) === real(dir) || real(path).startsWith(`${real(dir)}/`);

export async function listAll(kit, { sizeOf } = {}) {
  const { repository: repo, git, chains } = kit;
  const account = kit.accountHome ?? homedir();
  const trees = listWorktrees(git, repo.root);
  const summaries = chains.summary(repo.identity);
  const heads = summaries.map((summary) => summary.head);
  const alerts = [];
  const leased = summaries.filter((summary) => summary.head !== null).map((summary) => {
    const head = summary.head;
    const tree = trees.find((item) => real(item.path) === real(head.path)) ?? null;
    const observed = tree?.branch ?? head.branch;
    const row = { key: summary.key, state: head.state, branch: observed, recordedBranch: head.branch, path: head.path, client: head.client, session: head.session_id, epoch: head.epoch, branchChanged: observed !== head.branch };
    if (head.state === "held" && tree === null) {
      const pin = listPins(git, repo.root, head.branch).at(-1);
      alerts.push(`${head.key}: ${VANISHED}${pin ? `; newest pin ${pin.ref}` : ""}`);
    }
    if (row.branchChanged) alerts.push(`${head.key}: branch changed: ${head.branch} to ${observed}`);
    return row;
  });
  const roots = resolveRoots({ roots: loadForeignRoots(), repoRoot: repo.mainRoot, accountHome: account, env: kit.env ?? {} });
  const unleased = trees.filter((item) => real(item.path) !== real(repo.mainRoot) && !item.bare && leaseForPath(heads, { path: item.path, commonDir: repo.commonDir }) === null);
  const layout = worktreesDir(kit.home, repo.identity);
  const untracked = unleased.filter((item) => inside(item.path, layout)).map((item) => ({ path: item.path, branch: item.branch, detached: item.detached }));
  const foreign = foreignTable({ registered: trees, leasedPaths: heads.filter(Boolean).map((head) => head.path), mainRoot: repo.mainRoot, roots, sizeOf });
  const mine = typeof kit.evidence?.openPullsOfMine === "function" ? await kit.evidence.openPullsOfMine() : [];
  const local = new Set(trees.map((item) => item.branch).filter(Boolean));
  const remote = mine.filter((pull) => !local.has(pull.branch)).map((pull) => ({ branch: pull.branch, number: pull.number, title: pull.title ?? null }));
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
