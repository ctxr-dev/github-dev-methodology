import { join, relative, sep } from "node:path";
import { EXIT } from "../output.mjs";
import { safeSegment, worktreesDir } from "../paths.mjs";
import { repoId } from "../identity.mjs";
import { usageResult } from "./failure.mjs";
import { ConfigError, LAYER_KIND, layerPath, stampOf, usageError, writeLayer } from "./layers.mjs";

function parseId(text) {
  const parts = String(text ?? "").split("/");
  if (parts.length !== 3) return null;
  try {
    parts.forEach(safeSegment);
  } catch {
    return null;
  }
  return { host: parts[0].toLowerCase(), owner: parts[1], repo: parts[2] };
}

function worktreePaths(exec, cwd) {
  const result = exec.run("git", ["worktree", "list", "--porcelain"], { cwd });
  if (result.status !== 0) return [];
  return String(result.stdout).split("\n").filter((entry) => entry.startsWith("worktree ")).map((entry) => entry.slice("worktree ".length));
}

async function reserveParent(atomic, dir) {
  const marker = join(dir, ".calmer-move");
  await atomic.createExclusive(LAYER_KIND, marker, "");
  atomic.removeKind(LAYER_KIND, marker);
}

async function moveWorktrees({ env, from, to }) {
  const oldDir = worktreesDir(env.home, from);
  const moved = [];
  for (const path of worktreePaths(env.exec, env.cwd).filter((candidate) => candidate.startsWith(`${oldDir}${sep}`))) {
    const target = join(worktreesDir(env.home, to), relative(oldDir, path));
    await reserveParent(env.atomic, join(target, ".."));
    const result = env.exec.run("git", ["worktree", "move", path, target], { cwd: env.cwd });
    if (result.status !== 0) throw new ConfigError(`git could not move the worktree ${path} to ${target}: ${String(result.stderr).trim()}`);
    moved.push({ from: path, to: target });
  }
  return moved;
}

export async function runMove(args, env) {
  if (args.length !== 2) return usageResult("usage: calmer config move <host/owner/repo> <host/owner/repo>");
  const [from, to] = [parseId(args[0]), parseId(args[1])];
  if (from === null || to === null) return usageResult("calmer: give each repository as host/owner/repo");
  if (repoId(from) === repoId(to)) return usageResult("calmer: the old and the new name are the same");
  const source = env.atomic.readKind(LAYER_KIND, layerPath(env.home, "repo", from));
  if (source.status !== "ok") throw usageError(`there is no repository layer for ${repoId(from)}`);
  if (env.atomic.readKind(LAYER_KIND, layerPath(env.home, "repo", to)).status !== "missing") throw new ConfigError(`${repoId(to)} already has a repository layer`, "conflict");
  const worktrees = await moveWorktrees({ env, from, to });
  await writeLayer({ home: env.home, scope: "repo", identity: to, atomic: env.atomic, layer: { ...source.value, scope: stampOf("repo", to) } });
  env.atomic.removeKind(LAYER_KIND, layerPath(env.home, "repo", from));
  return { exit: EXIT.ok, lines: [`moved the layer of ${repoId(from)} to ${repoId(to)}`, ...worktrees.map((entry) => `moved the worktree ${entry.from} to ${entry.to}`)], data: { from: repoId(from), to: repoId(to), worktrees } };
}
