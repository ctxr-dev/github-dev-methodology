import { EXIT } from "../output.mjs";
import { previewFile, safeSegment } from "../paths.mjs";
import { repoId } from "../identity.mjs";
import { LeaseError } from "../leases/record.mjs";
import { moveRepositoryWork } from "../worktrees/move.mjs";
import { openPreview } from "./apply-preview.mjs";
import { usageResult } from "./failure.mjs";
import { ConfigError, LAYER_KIND, layerPath, stampOf, usageError, writeLayer } from "./layers.mjs";
import { carryFingerprint, storedFingerprint } from "./move-fingerprint.mjs";
import { MOVE_KIND, holdsSettings, writeMovePreview } from "./move-preview.mjs";

const MOVE_USAGE = "usage: calmer config move <host/owner/repo> <host/owner/repo>  |  calmer config move <host/owner/repo> <host/owner/repo> --apply <preview-id>";

function parseArgs(args) {
  const parsed = { names: [] };
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--apply") {
      parsed.apply = args[index + 1] ?? "";
      index += 1;
    } else parsed.names.push(args[index]);
  }
  return parsed;
}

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

function movableLayer(env, from, to) {
  const source = env.atomic.readKind(LAYER_KIND, layerPath(env.home, "repo", from));
  if (source.status !== "ok") throw usageError(`there is no repository layer for ${repoId(from)}`);
  if (env.atomic.readKind(LAYER_KIND, layerPath(env.home, "repo", to)).status !== "missing") throw new ConfigError(`${repoId(to)} already has a repository layer`, "conflict");
  return source.value;
}

async function moveWork({ env, from, to }) {
  try {
    return await moveRepositoryWork({ home: env.home, exec: env.exec, atomic: env.atomic, cwd: env.cwd, masker: env.masker, from, to });
  } catch (error) {
    if (error instanceof LeaseError) throw new ConfigError(error.message.replace(/^calmer: /, ""), error.exit === EXIT.conflict ? "conflict" : "state");
    throw error;
  }
}

async function applyMove({ env, from, to, id }) {
  const opened = openPreview({ id, env, kind: MOVE_KIND, what: "a config move" });
  if (opened.stored === undefined) return opened;
  if (opened.stored.from !== repoId(from) || opened.stored.to !== repoId(to)) return { exit: EXIT.error, lines: [`calmer: this preview moves ${opened.stored.from} to ${opened.stored.to}, not ${repoId(from)} to ${repoId(to)}`] };
  const layer = movableLayer(env, from, to);
  if (!holdsSettings(layer, opened.stored)) return { exit: EXIT.error, lines: [`calmer: the settings of ${repoId(from)} changed since the preview: make a new one`] };
  const stored = storedFingerprint(env, from);
  const moved = await moveWork({ env, from, to });
  await writeLayer({ home: env.home, scope: "repo", identity: to, atomic: env.atomic, layer: { ...layer, scope: stampOf("repo", to) } });
  env.atomic.removeKind(LAYER_KIND, layerPath(env.home, "repo", from));
  const carried = await carryFingerprint({ env, from, to, stored });
  env.atomic.removeKind("preview", previewFile(env.home, id));
  const lines = [
    `moved the layer of ${repoId(from)} to ${repoId(to)}`,
    ...moved.worktrees.map((entry) => `moved the worktree ${entry.from} to ${entry.to}`),
    ...moved.chains.map((entry) => `moved the lease chain of ${entry.key} (${entry.epochs} records)`),
    ...(carried ? ["moved the stored fingerprint of the rules"] : []),
  ];
  return { exit: EXIT.ok, lines, data: { from: repoId(from), to: repoId(to), worktrees: moved.worktrees, chains: moved.chains } };
}

export async function runMove(args, env) {
  const { names, apply } = parseArgs(args);
  if (names.length !== 2 || apply === "") return usageResult(MOVE_USAGE);
  const [from, to] = [parseId(names[0]), parseId(names[1])];
  if (from === null || to === null) return usageResult("calmer: give each repository as host/owner/repo");
  if (repoId(from) === repoId(to)) return usageResult("calmer: the old and the new name are the same");
  if (apply !== undefined) return applyMove({ env, from, to, id: apply });
  return writeMovePreview({ env, from, to, layer: movableLayer(env, from, to) });
}
