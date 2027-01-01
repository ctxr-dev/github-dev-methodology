import { lstatSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { EXIT } from "../output.mjs";
import { previewFile, safeSegment } from "../paths.mjs";
import { repoId } from "../identity.mjs";
import { LeaseError } from "../leases/record.mjs";
import { fingerprintFile } from "../merge/governance-record.mjs";
import { moveRepositoryWork } from "../worktrees/move.mjs";
import { openPreview } from "./apply-preview.mjs";
import { usageResult } from "./failure.mjs";
import { ConfigError, LAYER_KIND, layerPath, stampOf, usageError, writeLayer } from "./layers.mjs";
import { carryFingerprint, fingerprintToCarry } from "./move-fingerprint.mjs";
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

const LOCAL_ID = /^[0-9a-f]{16}$/;

function parseId(text) {
  const parts = String(text ?? "").split("/");
  try {
    parts.forEach(safeSegment);
  } catch {
    return null;
  }
  const host = parts[0].toLowerCase();
  if (host === "local") return parts.length === 2 && LOCAL_ID.test(parts[1]) ? { host, owner: null, repo: parts[1] } : null;
  return parts.length === 3 ? { host, owner: parts[1], repo: parts[2] } : null;
}

const lowerCaseId = (id) => (id === null || id.owner === null ? id : { ...id, owner: id.owner.toLowerCase(), repo: id.repo.toLowerCase() });

const withScope = (layer, to) => ({ ...layer, scope: stampOf("repo", to) });

function movableLayer(env, from, to, { resume = false } = {}) {
  const source = env.atomic.readKind(LAYER_KIND, layerPath(env.home, "repo", from));
  if (source.status !== "ok") throw usageError(`there is no repository layer for ${repoId(from)}`);
  const target = env.atomic.readKind(LAYER_KIND, layerPath(env.home, "repo", to));
  if (target.status === "missing") return { layer: source.value, written: false };
  if (!resume) throw new ConfigError(`${repoId(to)} already has a repository layer`, "conflict");
  if (target.status === "ok" && isDeepStrictEqual(target.value, withScope(source.value, to))) return { layer: source.value, written: true };
  throw new ConfigError(`${repoId(to)} already has a repository layer`, "conflict");
}

function refuseLinks(home, names) {
  const files = names.flatMap((name) => [layerPath(home, "repo", name), fingerprintFile(home, name)]);
  const link = files.find((file) => lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink());
  if (link !== undefined) throw new ConfigError(`${link} is a symlink, so nothing is moved: put a regular file there or remove it, then run this again`, "conflict");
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
  const { layer, written } = movableLayer(env, from, to, { resume: true });
  if (!holdsSettings(layer, opened.stored)) return { exit: EXIT.error, lines: [`calmer: the settings of ${repoId(from)} changed since the preview: make a new one`] };
  refuseLinks(env.home, [from, to]);
  const carry = fingerprintToCarry(env, from, to);
  const moved = await moveWork({ env, from, to });
  if (!written) await writeLayer({ home: env.home, scope: "repo", identity: to, atomic: env.atomic, layer: withScope(layer, to) });
  const carried = carryFingerprint({ env, from, to, carry });
  env.atomic.removeKind(LAYER_KIND, layerPath(env.home, "repo", from));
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
  const [from, to] = [parseId(names[0]), lowerCaseId(parseId(names[1]))];
  if (from === null || to === null) return usageResult("calmer: give each repository as host/owner/repo");
  if (repoId(from) === repoId(to)) return usageResult("calmer: the old and the new name are the same");
  if (apply !== undefined) return applyMove({ env, from, to, id: apply });
  return writeMovePreview({ env, from, to, layer: movableLayer(env, from, to).layer });
}
