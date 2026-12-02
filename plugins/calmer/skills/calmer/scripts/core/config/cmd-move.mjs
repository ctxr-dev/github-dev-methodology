import { EXIT } from "../output.mjs";
import { safeSegment } from "../paths.mjs";
import { repoId } from "../identity.mjs";
import { LeaseError } from "../leases/record.mjs";
import { moveRepositoryWork } from "../worktrees/move.mjs";
import { usageResult } from "./failure.mjs";
import { ConfigError, LAYER_KIND, layerPath, stampOf, usageError, writeLayer } from "./layers.mjs";
import { carryFingerprint, storedFingerprint } from "./move-fingerprint.mjs";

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

async function moveWork({ env, from, to }) {
  try {
    return await moveRepositoryWork({ home: env.home, exec: env.exec, atomic: env.atomic, cwd: env.cwd, masker: env.masker, from, to });
  } catch (error) {
    if (error instanceof LeaseError) throw new ConfigError(error.message.replace(/^calmer: /, ""), error.exit === EXIT.conflict ? "conflict" : "state");
    throw error;
  }
}

export async function runMove(args, env) {
  if (args.length !== 2) return usageResult("usage: calmer config move <host/owner/repo> <host/owner/repo>");
  const [from, to] = [parseId(args[0]), parseId(args[1])];
  if (from === null || to === null) return usageResult("calmer: give each repository as host/owner/repo");
  if (repoId(from) === repoId(to)) return usageResult("calmer: the old and the new name are the same");
  const source = env.atomic.readKind(LAYER_KIND, layerPath(env.home, "repo", from));
  if (source.status !== "ok") throw usageError(`there is no repository layer for ${repoId(from)}`);
  if (env.atomic.readKind(LAYER_KIND, layerPath(env.home, "repo", to)).status !== "missing") throw new ConfigError(`${repoId(to)} already has a repository layer`, "conflict");
  const stored = storedFingerprint(env, from);
  const moved = await moveWork({ env, from, to });
  await writeLayer({ home: env.home, scope: "repo", identity: to, atomic: env.atomic, layer: { ...source.value, scope: stampOf("repo", to) } });
  env.atomic.removeKind(LAYER_KIND, layerPath(env.home, "repo", from));
  const carried = await carryFingerprint({ env, from, to, stored });
  const lines = [
    `moved the layer of ${repoId(from)} to ${repoId(to)}`,
    ...moved.worktrees.map((entry) => `moved the worktree ${entry.from} to ${entry.to}`),
    ...moved.chains.map((entry) => `moved the lease chain of ${entry.key} (${entry.epochs} records)`),
    ...(carried ? ["moved the stored fingerprint of the rules"] : []),
  ];
  return { exit: EXIT.ok, lines, data: { from: repoId(from), to: repoId(to), worktrees: moved.worktrees, chains: moved.chains } };
}
