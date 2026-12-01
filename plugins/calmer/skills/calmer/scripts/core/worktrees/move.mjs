import { isAbsolute, join, relative } from "node:path";
import { repoId } from "../identity.mjs";
import { applyChainMove, planChainMove } from "../leases/move.mjs";
import { createChains } from "../leases/chain.mjs";
import { LeaseError } from "../leases/record.mjs";
import { worktreesDir } from "../paths.mjs";
import { createGit, listWorktrees } from "./git.mjs";
import { isOwnLock } from "./names.mjs";
import { real } from "./repository.mjs";

const CONFLICT = 5;
const FAILURE = 1;

function relativeUnder(dirs, path) {
  for (const dir of dirs) {
    for (const candidate of [path, real(path)]) {
      const found = relative(dir, candidate);
      if (found !== "" && found !== ".." && !found.startsWith("../") && !isAbsolute(found)) return found;
    }
  }
  return null;
}

function refusalText(refusal, { to }) {
  if (refusal.kind === "locked") return `${refusal.path} is locked by something other than calmer, so it is not moved`;
  if (refusal.kind === "busy") return `the work item ${refusal.key} is ${refusal.state}: let it finish or run calmer worktrees repair`;
  return `${repoId(to)} already has a lease chain for ${refusal.key}`;
}

async function reserveParent(atomic, dir) {
  const marker = join(dir, ".calmer-move");
  await atomic.createExclusive("worktree-copy", marker, "");
  atomic.removeKind("worktree-copy", marker);
}

async function moveOne({ git, cwd, atomic }, tree, target) {
  const current = listWorktrees(git, cwd).find((item) => real(item.path) === real(tree.path));
  if (current?.locked && !isOwnLock(current.lockReason)) throw new LeaseError(`${tree.path} is locked by something other than calmer, so it is not moved`, CONFLICT);
  await reserveParent(atomic, join(target, ".."));
  const force = current?.locked ? ["-f", "-f"] : [];
  const result = git.run(cwd, ["worktree", "move", ...force, "--", tree.path, target]);
  if (result.status !== 0) throw new LeaseError(`git could not move the worktree ${tree.path} to ${target}: ${String(result.stderr).trim()}`, FAILURE);
}

export async function moveRepositoryWork({ home, exec, atomic, cwd, masker, fsType, from, to }) {
  const git = createGit({ exec });
  const chains = createChains({ atomic, home, fsType, masker });
  const oldDirs = [worktreesDir(home, from), worktreesDir(real(home), from)];
  const newDir = worktreesDir(home, to);
  const targetOf = (path) => {
    const found = relativeUnder(oldDirs, path);
    return found === null ? null : join(newDir, found);
  };
  const trees = listWorktrees(git, cwd).filter((item) => !item.bare && targetOf(item.path) !== null);
  const { plan, refusals } = planChainMove({ chains, home, fsType }, { from, to, rewritePath: (path) => targetOf(path) ?? path });
  const blocked = [
    ...trees.filter((item) => item.locked && !isOwnLock(item.lockReason)).map((item) => ({ kind: "locked", path: item.path })),
    ...refusals,
  ];
  if (blocked.length > 0) throw new LeaseError(blocked.map((refusal) => refusalText(refusal, { to })).join("; "), CONFLICT);
  const moved = [];
  for (const tree of trees) {
    const target = targetOf(tree.path);
    await moveOne({ git, cwd, atomic }, tree, target);
    moved.push({ from: tree.path, to: target });
  }
  return { worktrees: moved, chains: await applyChainMove({ atomic, masker }, plan) };
}
