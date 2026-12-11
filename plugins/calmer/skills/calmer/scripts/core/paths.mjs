import { existsSync, readFileSync, realpathSync } from "node:fs";
import { userInfo } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import { canonicalKey } from "./work-key.mjs";

export const SENTINEL_NAME = ".calmer.configured";
export const DEFAULT_HOME_NAME = ".calmer";
export const WORKTREES_ROOT_KEY = "worktrees.root";
const LEGACY_SENTINEL = /^configured \d+$/;
const PREVIEW_ID = /^[0-9a-f]{16}$/;

export function accountFolder() {
  return userInfo().homedir;
}

export const sentinelPath = (account) => join(account, SENTINEL_NAME);

export const defaultHome = (account) => join(account, DEFAULT_HOME_NAME);

export const defaultWorktreesRoot = (account) => join(account, "Calmer", "worktrees");

export const legacyWorktreesRoot = (home) => join(home, "worktrees");

export function readSentinel(account) {
  const path = sentinelPath(account);
  if (!existsSync(path)) return { state: "missing", path, home: null };
  const line = readFileSync(path, "utf8").split("\n")[0].trim();
  if (LEGACY_SENTINEL.test(line)) return { state: "legacy", path, home: null, line };
  if (!isAbsolute(line)) return { state: "invalid", path, home: null, line };
  return { state: "ok", path, home: line };
}

export function calmerHome(account) {
  const sentinel = readSentinel(account);
  return sentinel.state === "ok" ? sentinel.home : null;
}

export function safeSegment(value) {
  const text = String(value);
  if (text === "" || text === "." || text === ".." || /[/\\\0]/.test(text)) throw new Error(`calmer: "${text}" is not a safe path segment`);
  return text;
}

export function recordedWorktreesRoot(home) {
  let document;
  try {
    document = JSON.parse(readFileSync(join(home, "config.json"), "utf8"));
  } catch {
    return null;
  }
  const value = document?.set?.[WORKTREES_ROOT_KEY];
  return typeof value === "string" && isAbsolute(value) ? value : null;
}

export const worktreesRoot = (home) => recordedWorktreesRoot(home) ?? legacyWorktreesRoot(home);

export const worktreeRoots = (home) => [...new Set([worktreesRoot(home), legacyWorktreesRoot(home)])];

export function realpathOf(path) {
  let existing = resolve(path);
  const tail = [];
  while (!existsSync(existing) && dirname(existing) !== existing) {
    tail.unshift(basename(existing));
    existing = dirname(existing);
  }
  return join(realpathSync.native(existing), ...tail);
}

function reaches(from, to) {
  const way = relative(from, to);
  return way !== ".." && !way.startsWith(`..${sep}`) && !isAbsolute(way);
}

export function worktreesRootOverlap(home, root) {
  const base = realpathOf(home);
  const folder = realpathOf(root);
  if (folder === legacyWorktreesRoot(base)) return null;
  if (folder === base) return "is-home";
  if (reaches(base, folder)) return "inside-home";
  return reaches(folder, base) ? "holds-home" : null;
}

export function homeTree(home) {
  const worktreesInHome = worktreesRoot(home) === legacyWorktreesRoot(home);
  return Object.freeze({
    config: join(home, "config.json"),
    profiles: join(home, "profiles"),
    orgs: join(home, "orgs"),
    repos: join(home, "repos"),
    clones: join(home, "clones"),
    contrib: join(home, "contrib"),
    leases: join(home, "leases"),
    ...(worktreesInHome ? { worktrees: legacyWorktreesRoot(home) } : {}),
    state: join(home, "state"),
    drift: join(home, "drift"),
    previews: join(home, "previews"),
    secretsKey: join(home, "secrets.key"),
    secretsAllow: join(home, "secrets-allow.json"),
  });
}

export const stateFile = (home, ...parts) => join(home, "state", ...parts.map(safeSegment));

export const switchFile = (home) => stateFile(home, "switch.json");
export const toolPathsFile = (home) => stateFile(home, "tool-paths");
export const nodePathFile = (home) => stateFile(home, "node-path");

export function previewFile(home, id) {
  if (!PREVIEW_ID.test(id)) throw new Error(`calmer: "${id}" is not a preview id`);
  return join(home, "previews", `${id}.json`);
}

function identityDir(root, identity) {
  if (identity.host === "local") return join(root, "local", safeSegment(identity.repo));
  return join(root, safeSegment(identity.host), safeSegment(identity.owner), safeSegment(identity.repo));
}

export const repoLayerDir = (home, identity) => identityDir(join(home, "repos"), identity);
export const worktreesDir = (home, identity) => identityDir(worktreesRoot(home), identity);
export const leaseChainDir = (home, identity, key) => join(identityDir(join(home, "leases"), identity), safeSegment(canonicalKey(key)));
