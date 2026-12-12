import { readFileSync, statSync } from "node:fs";
import { userInfo } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { accountFolder, defaultHome, readSentinel, worktreeRoots } from "../paths.mjs";
import { shippedGuardData } from "./guard-shipped.mjs";
import { rootBases } from "./protected-roots.mjs";
import { nativeRealpath } from "./resolve-path.mjs";

const TOOL_RECORD_KEYS = ["git", "gh", "ps"];
const absolute = (value) => typeof value === "string" && isAbsolute(value);

function readText(path) {
  try {
    return { status: "ok", text: readFileSync(path, "utf8") };
  } catch (error) {
    return { status: error.code === "ENOENT" ? "missing" : "unreadable", text: "" };
  }
}

function readJson(path) {
  const read = readText(path);
  if (read.status !== "ok") return { status: read.status, value: null };
  try {
    return { status: "ok", value: JSON.parse(read.text) };
  } catch {
    return { status: "unreadable", value: null };
  }
}

function nodeRecord(state) {
  const read = readText(join(state, "node-path"));
  const line = read.text.split("\n")[0].trim();
  if (read.status !== "ok") return { status: read.status, paths: [] };
  return absolute(line) ? { status: "ok", paths: [line] } : { status: "unreadable", paths: [] };
}

function toolRecord(state) {
  const read = readJson(join(state, "tool-paths"));
  if (read.status !== "ok") return { status: read.status, paths: [] };
  if (read.value === null || typeof read.value !== "object" || Array.isArray(read.value)) return { status: "unreadable", paths: [] };
  return { status: "ok", paths: TOOL_RECORD_KEYS.map((key) => read.value[key]).filter(absolute) };
}

function gitConfigRecord(state) {
  const read = readJson(join(state, "git-config-files"));
  if (read.status !== "ok") return { status: read.status, paths: [] };
  const files = read.value?.files;
  if (!Array.isArray(files) || !files.every(absolute)) return { status: "unreadable", paths: [] };
  return { status: "ok", paths: files };
}

function marketplaces(bases) {
  const catalogs = [];
  const sources = [];
  const statuses = [];
  for (const base of bases) {
    const read = readJson(join(base, "marketplaces.json"));
    statuses.push(read.status);
    if (read.status !== "ok" || !Array.isArray(read.value?.marketplaces)) continue;
    for (const entry of read.value.marketplaces) {
      if (absolute(entry?.catalogPath)) catalogs.push(entry.catalogPath);
      if (entry?.sourceType === "local" && absolute(entry.sourceUri)) sources.push(entry.sourceUri);
    }
  }
  const status = statuses.includes("unreadable") ? "unreadable" : statuses.includes("ok") ? "ok" : "missing";
  return { status, catalogs: [...new Set(catalogs)], sources: [...new Set(sources)] };
}

function gitDirectoryOf(folder) {
  const entry = join(folder, ".git");
  const info = statSync(entry, { throwIfNoEntry: false });
  if (info === undefined) return undefined;
  if (info.isDirectory()) return [entry];
  const pointer = /^gitdir:\s*(.+)$/m.exec(readText(entry).text);
  if (pointer === null) return [];
  const gitdir = resolve(folder, pointer[1].trim());
  const common = readText(join(gitdir, "commondir")).text.trim();
  return common === "" ? [gitdir] : [gitdir, resolve(gitdir, common)];
}

export function gitDirsOf(cwd) {
  if (!absolute(cwd)) return [];
  let folder = cwd;
  for (;;) {
    const found = gitDirectoryOf(folder);
    if (found !== undefined) return found;
    const parent = dirname(folder);
    if (parent === folder) return [];
    folder = parent;
  }
}

export function loadProtectedFacts(ports = {}) {
  const account = ports.account ?? accountFolder();
  const env = ports.env ?? process.env;
  const sentinel = readSentinel(account);
  const calmerHome = sentinel.state === "ok" ? sentinel.home : defaultHome(account);
  const state = join(calmerHome, "state");
  const node = nodeRecord(state);
  const tools = toolRecord(state);
  const config = gitConfigRecord(state);
  const cwd = absolute(ports.cwd) ? ports.cwd : null;
  const ompBases = rootBases("ompRoot", (ports.guardData ?? shippedGuardData()).protectedPaths, { account, env, calmerHome, cwd });
  const omp = marketplaces(ompBases);
  return {
    account,
    calmerHome,
    cwd,
    env,
    recordedTools: [...node.paths, ...tools.paths],
    gitConfigFiles: config.paths,
    ompCatalogs: omp.catalogs,
    ompSources: omp.sources,
    gitDirs: gitDirsOf(ports.cwd),
    worktreeRoots: worktreeRoots(calmerHome),
    realpath: ports.realpath ?? nativeRealpath,
    records: { sentinel: sentinel.state, nodePath: node.status, toolPaths: tools.status, gitConfigFiles: config.status, ompMarketplaces: omp.status },
  };
}

function passwdHome(name) {
  const read = readText("/etc/passwd");
  for (const line of read.text.split("\n")) {
    const fields = line.split(":");
    if (fields[0] === name && absolute(fields[5])) return fields[5];
  }
  return null;
}

export const accountHomeOf = (account) => (name) => (name === userInfo().username ? account : passwdHome(name));
