import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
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

const occupied = (path) => {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
};

const boundTo = (git, gitDir) => gitDir === null ? git : { ...git, run: (cwd, args, options) => git.run(cwd, [`--git-dir=${gitDir}`, ...args], options) };

const spelledOnDisk = (path) => {
  try {
    return realpathSync.native(path);
  } catch {
    return path;
  }
};

function linked({ git, anchor, common }, tree) {
  const adminDir = git.text(anchor, ["-C", tree.path, "rev-parse", "--path-format=absolute", "--git-dir"]);
  if (adminDir === null || common === null || dirname(real(adminDir)) !== join(real(common), "worktrees")) return false;
  try {
    return real(dirname(resolve(adminDir, readFileSync(join(adminDir, "gitdir"), "utf8").trim()))) === real(tree.path);
  } catch {
    return false;
  }
}

function relativeUnder(dirs, path) {
  for (const dir of dirs) {
    for (const candidate of [path, real(path)]) {
      const found = relative(dir, candidate);
      if (found !== "" && found !== ".." && !found.startsWith("../") && !isAbsolute(found)) return found;
    }
  }
  return null;
}

function refusalText(refusal, { to, cwd }) {
  if (refusal.kind === "locked") return `${refusal.path} is locked by something other than calmer, so it is not moved`;
  if (refusal.kind === "busy") return `the work item ${refusal.key} is ${refusal.state}: let it finish or run calmer worktrees repair`;
  if (refusal.kind === "unseen") return refusal.inside ? `${refusal.path} exists but is not a worktree of this repository: remove or rename it` : `${refusal.path} is not a worktree of the repository in ${cwd}: run this from inside the repository, so that the worktree moves with its lease`;
  if (refusal.kind === "occupied") return `${refusal.path} already exists, so the worktree ${refusal.tree} is not moved there: remove or rename that folder`;
  if (refusal.kind === "unlinked") return `${refusal.path} is listed as a worktree of this repository, but its folder is not linked to it any more: restore the folder or remove it, then run this again`;
  return `${repoId(to)} already has a lease chain for ${refusal.key}`;
}

async function reserveParent(atomic, dir) {
  const marker = join(dir, ".calmer-move");
  await atomic.createExclusive("worktree-copy", marker, "");
  atomic.removeKind("worktree-copy", marker);
}

const registeredAt = (git, cwd, path) => listWorktrees(git, cwd).some((item) => real(item.path) === real(path));

async function moveOne({ git, cwd, atomic }, tree, target) {
  const current = listWorktrees(git, cwd).find((item) => real(item.path) === real(tree.path));
  if (current?.locked && !isOwnLock(current.lockReason)) throw new LeaseError(`${tree.path} is locked by something other than calmer, so it is not moved`, CONFLICT);
  await reserveParent(atomic, join(target, ".."));
  const force = current?.locked ? ["-f", "-f"] : [];
  const result = git.run(cwd, ["worktree", "move", ...force, "--", tree.path, target]);
  if (result.status !== 0) throw new LeaseError(`git could not move the worktree ${tree.path} to ${target}: ${String(result.stderr).trim()}`, FAILURE);
  if (registeredAt(git, cwd, target)) return;
  const nested = join(target, basename(tree.path));
  const back = registeredAt(git, cwd, nested) ? git.run(cwd, ["worktree", "move", ...force, "--", nested, tree.path]) : { status: 1 };
  const where = back.status === 0 ? `it was put back at ${tree.path}` : `it is at ${nested} and no lease path was changed`;
  throw new LeaseError(`git did not put the worktree ${tree.path} at ${target}, so the move stopped: ${where}`, FAILURE);
}

function forgetGone({ git, cwd }, tree) {
  const force = tree.locked ? ["-f", "-f"] : [];
  const result = git.run(cwd, ["worktree", "remove", ...force, "--", tree.path]);
  if (result.status !== 0) throw new LeaseError(`git could not forget the worktree ${tree.path}, whose folder is gone: ${String(result.stderr).trim()}`, FAILURE);
}

export async function moveRepositoryWork({ home, exec, atomic, cwd, masker, fsType, from, to }) {
  const git = createGit({ exec });
  const chains = createChains({ atomic, home, fsType, masker });
  const typedDir = worktreesDir(home, from);
  const oldDirs = [typedDir, worktreesDir(real(home), from), spelledOnDisk(typedDir)];
  const newDir = worktreesDir(home, to);
  const targetOf = (path) => {
    const found = relativeUnder(oldDirs, path);
    return found === null ? null : join(newDir, found);
  };
  const trees = listWorktrees(git, cwd).filter((item) => !item.bare && targetOf(item.path) !== null);
  const present = trees.filter((item) => occupied(item.path));
  const gone = trees.filter((item) => !occupied(item.path));
  const heads = chains.summary(from).map((summary) => summary.head);
  const common = git.text(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  const anchor = common ?? cwd;
  const store = boundTo(git, common);
  const inside = (head) => common !== null && real(common) === real(head.common_dir);
  const unseen = heads.filter((head) => head !== null && targetOf(head.path) !== null && occupied(head.path) && !trees.some((item) => real(item.path) === real(head.path)));
  const { plan, refusals } = planChainMove({ chains, home, fsType }, { from, to, rewritePath: (path) => targetOf(path) ?? path });
  const blocked = [
    ...unseen.map((head) => ({ kind: "unseen", path: head.path, inside: inside(head) })),
    ...trees.filter((item) => item.locked && !isOwnLock(item.lockReason)).map((item) => ({ kind: "locked", path: item.path })),
    ...present.filter((item) => !linked({ git, anchor, common }, item)).map((item) => ({ kind: "unlinked", path: item.path })),
    ...present.filter((item) => occupied(targetOf(item.path))).map((item) => ({ kind: "occupied", path: targetOf(item.path), tree: item.path })),
    ...refusals,
  ];
  if (blocked.length > 0) throw new LeaseError(blocked.map((refusal) => refusalText(refusal, { to, cwd })).join("; "), CONFLICT);
  for (const tree of gone) forgetGone({ git: store, cwd: anchor }, tree);
  const moved = [];
  for (const tree of present) {
    const target = targetOf(tree.path);
    await moveOne({ git: store, cwd: anchor, atomic }, tree, target);
    moved.push({ from: tree.path, to: target });
  }
  return { worktrees: moved, chains: await applyChainMove({ atomic, masker }, plan) };
}
