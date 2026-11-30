import { createHash } from "node:crypto";
import { GateError } from "./errors.mjs";
import { git, showFile } from "./git.mjs";

export const OWNERSHIP_FILE = "openspec/ownership/process-tooling.json";
const GLOB_TAIL = /\/\*{1,2}$/;

export const isEvidencePath = (path) => path === "evidence" || path.startsWith("evidence/");

export const coversPath = (prefix, path) => path === prefix || path.startsWith(`${prefix}/`);

const byPath = (a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

export function normalizePrefix(raw) {
  return String(raw).trim().replace(/^\.\//, "").replace(GLOB_TAIL, "").replace(/\/+$/, "");
}

export function parseTree(output) {
  return output.split("\0").filter(Boolean).map((record) => {
    const tab = record.indexOf("\t");
    const [mode, type, blob] = record.slice(0, tab).split(" ");
    return { mode, type, blob, path: record.slice(tab + 1) };
  });
}

export function treeEntries(cwd, commit) {
  const { stdout } = git(cwd, ["ls-tree", "-r", "-z", commit]);
  return parseTree(stdout).sort(byPath);
}

function digestOf(entries, tail = "") {
  const hash = createHash("sha256");
  for (const { mode, blob, path } of entries) hash.update(`${mode} ${blob} ${path}\0`);
  return hash.update(tail).digest("hex");
}

export function treeFingerprint(entries) {
  return digestOf(entries.filter((entry) => !isEvidencePath(entry.path)));
}

export function canonicalScripts(scripts) {
  return JSON.stringify(Object.fromEntries(Object.entries(scripts).sort(([a], [b]) => (a < b ? -1 : 1))));
}

export function gateDigestOf(entries, prefixes, scripts) {
  const covered = entries.filter((entry) => prefixes.some((prefix) => coversPath(prefix, entry.path)));
  return digestOf(covered, `\0scripts\0${canonicalScripts(scripts)}`);
}

function readJsonAt(cwd, commit, path) {
  const text = showFile(cwd, commit, path);
  if (text === null) throw new GateError(`${path} is missing at ${commit.slice(0, 12)}`);
  try {
    return JSON.parse(text);
  } catch {
    throw new GateError(`${path} at ${commit.slice(0, 12)} is not valid JSON`);
  }
}

export function gatePrefixes(cwd, commit) {
  const { prefixes } = readJsonAt(cwd, commit, OWNERSHIP_FILE);
  if (!Array.isArray(prefixes) || prefixes.length === 0) {
    throw new GateError(`${OWNERSHIP_FILE} at ${commit.slice(0, 12)} lists no prefixes`);
  }
  return prefixes.map(normalizePrefix);
}

export function describeCommit(cwd, commit) {
  const entries = treeEntries(cwd, commit);
  const { scripts = {} } = readJsonAt(cwd, commit, "package.json");
  return {
    commit,
    entries,
    fingerprint: treeFingerprint(entries),
    gateDigest: gateDigestOf(entries, gatePrefixes(cwd, commit), scripts),
  };
}
