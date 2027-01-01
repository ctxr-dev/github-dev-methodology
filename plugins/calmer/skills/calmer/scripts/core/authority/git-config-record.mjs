import { existsSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { ON_DISK_VERSION } from "../fs-atomic.mjs";
import { stateFile } from "../paths.mjs";

export const RECORD_KIND = "git-config-files";
export const MAX_INCLUDE_DEPTH = 10;
const INCLUDE_KEYS = "^include(if\\..*)?\\.path$";
const FILE_ORIGIN = "file:";

export const gitConfigRecordPath = (home) => stateFile(home, RECORD_KIND);

const lines = (text) => String(text ?? "").split("\n").map((line) => line.replace(/\r$/, "")).filter((line) => line !== "");

function ask(git, args, cwd) {
  const done = git(args, cwd);
  return done.status === 0 ? lines(done.stdout) : [];
}

function originFiles(listing) {
  const found = [];
  for (const line of listing) {
    if (!line.startsWith(FILE_ORIGIN)) continue;
    const tab = line.indexOf("\t");
    found.push(line.slice(FILE_ORIGIN.length, tab < 0 ? undefined : tab));
  }
  return found;
}

function expandTarget(target, file, account) {
  if (target === "~") return account;
  if (target.startsWith("~/")) return join(account, target.slice(2));
  return isAbsolute(target) ? target : resolve(dirname(file), target);
}

function valueOf(line) {
  const space = line.indexOf(" ");
  return space < 0 ? "" : line.slice(space + 1).trim();
}

function includeTargets(file, { git, cwd, account }) {
  return ask(git, ["config", "--file", file, "--get-regexp", INCLUDE_KEYS], cwd)
    .map(valueOf)
    .filter((target) => target !== "")
    .map((target) => expandTarget(target, file, account));
}

export function collectGitConfigFiles({ git, cwd, account, exists }) {
  const seeds = [
    ...ask(git, ["var", "GIT_CONFIG_SYSTEM"], cwd),
    ...ask(git, ["var", "GIT_CONFIG_GLOBAL"], cwd),
    ...originFiles(ask(git, ["config", "--list", "--show-origin"], cwd)),
  ];
  const found = new Set();
  const queue = seeds.map((path) => ({ path: resolve(cwd, path), depth: 0 }));
  while (queue.length > 0) {
    const { path, depth } = queue.shift();
    if (found.has(path)) continue;
    found.add(path);
    if (depth >= MAX_INCLUDE_DEPTH || !exists(path)) continue;
    for (const target of includeTargets(path, { git, cwd, account })) queue.push({ path: target, depth: depth + 1 });
  }
  return [...found].sort();
}

export async function writeGitConfigRecord({ atomic, home, git, cwd, account, exists }) {
  const files = collectGitConfigFiles({ git, cwd, account, exists });
  const path = gitConfigRecordPath(home);
  await atomic.writeKind(RECORD_KIND, path, { v: ON_DISK_VERSION, files });
  return { path, files };
}

const validShape = (value) => value?.v === ON_DISK_VERSION && Array.isArray(value.files) && value.files.every((file) => typeof file === "string" && isAbsolute(file));

export function loadGitConfigRecord({ atomic, home }) {
  const stored = atomic.readKind(RECORD_KIND, gitConfigRecordPath(home));
  if (stored.status === "missing") return { status: "missing", files: [] };
  if (stored.status !== "ok" || !validShape(stored.value)) return { status: "unreadable", files: [] };
  return { status: "ok", files: stored.value.files };
}

export const recordedConfigFiles = (record) => (record.status === "ok" ? record.files : []);

export function compareGitConfigRecord(record, current) {
  const recorded = new Set(record.files);
  const live = new Set(current);
  const added = current.filter((file) => !recorded.has(file));
  const removed = record.files.filter((file) => !live.has(file));
  return { same: record.status === "ok" && added.length === 0 && removed.length === 0, added, removed };
}

function remembered(git) {
  const seen = new Map();
  return (args, where) => {
    const key = [where, ...args].join("\0");
    if (!seen.has(key)) seen.set(key, git(args, where));
    return seen.get(key);
  };
}

export async function updateGitConfigRecord({ atomic, home, exec, cwd, account, exists = existsSync, wasCut = () => false }) {
  try {
    const query = { git: remembered((args, where) => exec.run("git", args, { cwd: where })), cwd, account, exists };
    const current = collectGitConfigFiles(query);
    if (current.length === 0 || wasCut()) return false;
    const record = loadGitConfigRecord({ atomic, home });
    if (record.status === "ok" && compareGitConfigRecord(record, current).same) return false;
    await writeGitConfigRecord({ atomic, home, ...query });
    return true;
  } catch {
    return false;
  }
}
