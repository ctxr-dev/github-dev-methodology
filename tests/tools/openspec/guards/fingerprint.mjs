import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { listChanges, specFiles } from "../lib/changes.mjs";
import { DataError } from "../lib/data-error.mjs";
import { repoPath } from "../lib/path-prefix.mjs";
import { blocksOfKinds, parseSpecText, requirementEntries } from "../lib/spec-text.mjs";

export const name = "fingerprint";

const DIGEST = /^[0-9a-f]{64}$/;
const USAGE = "usage: node tests/tools/openspec/cli.mjs base <change>";
const TARGET_LABELS = new Map([["modified", "MODIFIED"], ["removed", "REMOVED"], ["renamed-from", "RENAMED"]]);

const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

function mainFingerprints(root, capability) {
  const file = join(root, "openspec", "specs", capability, "spec.md");
  if (!existsSync(file)) return new Map();
  const doc = parseSpecText(readFileSync(file, "utf8"));
  return new Map(blocksOfKinds(doc, ["requirements"]).map(({ block }) => [
    block.name, sha256(doc.lines.slice(block.headerIndex, block.end).join("\n").trimEnd()),
  ]));
}

function mainLookup(root) {
  const cache = new Map();
  return (capability) => {
    if (!cache.has(capability)) cache.set(capability, mainFingerprints(root, capability));
    return cache.get(capability);
  };
}

function deltaTargets({ capability, file }) {
  const entries = requirementEntries(parseSpecText(readFileSync(file, "utf8")));
  const renamedTo = new Set(entries.filter(({ kind }) => kind === "renamed-to").map((entry) => entry.name));
  return entries
    .filter(({ kind, name: target }) => TARGET_LABELS.has(kind) && !(kind === "modified" && renamedTo.has(target)))
    .map(({ kind, name: target, line }) => ({
      capability, file, line, label: TARGET_LABELS.get(kind), name: target,
    }));
}

const targetsOf = (changeDir) => specFiles(join(changeDir, "specs")).flatMap(deltaTargets);

function readBase(file, where) {
  if (!existsSync(file)) return { base: {}, problems: [] };
  try {
    const base = JSON.parse(readFileSync(file, "utf8"));
    const valid = isObject(base) && Object.values(base).every(
      (entries) => isObject(entries) && Object.values(entries).every((digest) => DIGEST.test(digest)),
    );
    return valid
      ? { base, problems: [] }
      : { base: {}, problems: [`${where}: must map each capability to {<requirement name>: <sha256 of its block>}`] };
  } catch {
    return { base: {}, problems: [`${where}: not valid JSON`] };
  }
}

function targetProblem(target, current, recorded, baseWhere) {
  if (current === undefined) return "is not in the current main spec (a change modifies only archived requirements)";
  if (recorded === undefined) return `has no fingerprint in ${baseWhere}, record the base`;
  return recorded === current
    ? null
    : "changed in the main spec after base.json recorded it, write the delta again from the current block and record the base again";
}

function changeFailures(root, { dir }) {
  const targets = targetsOf(dir);
  if (targets.length === 0) return [];
  const baseWhere = repoPath(root, join(dir, "base.json"));
  const { base, problems } = readBase(join(dir, "base.json"), baseWhere);
  if (problems.length > 0) return problems;
  const mainOf = mainLookup(root);
  const failures = [];
  for (const target of targets) {
    const problem = targetProblem(target, mainOf(target.capability).get(target.name), base[target.capability]?.[target.name], baseWhere);
    if (problem) failures.push(`${repoPath(root, target.file)}:${target.line}: ${target.label} target "${target.name}" ${problem}`);
  }
  return failures;
}

function activeChange(root, change) {
  const found = listChanges(root).active.find(({ id }) => id === change);
  if (!found) throw new DataError([`openspec/changes/${change} does not exist`]);
  return found;
}

export function recordBase({ root, change }) {
  const { dir } = activeChange(root, change);
  const mainOf = mainLookup(root);
  const recorded = new Map();
  for (const target of targetsOf(dir)) {
    const digest = mainOf(target.capability).get(target.name);
    if (digest !== undefined) recorded.set(`${target.capability}\n${target.name}`, { ...target, digest });
  }
  const base = {};
  for (const key of [...recorded.keys()].sort()) {
    const { capability, name: target, digest } = recorded.get(key);
    (base[capability] ??= {})[target] = digest;
  }
  if (recorded.size === 0) return { path: null, base };
  const path = join(dir, "base.json");
  writeFileSync(path, `${JSON.stringify(base, null, 2)}\n`);
  return { path, base };
}

export async function check({ root, change }) {
  const { active } = listChanges(root);
  const selected = change === undefined ? active : active.filter((entry) => entry.id === change);
  if (change !== undefined && selected.length === 0) return [`openspec/changes/${change} does not exist`];
  return selected.flatMap((entry) => changeFailures(root, entry));
}

export async function run(args, { root = process.cwd(), stdout = console.log, stderr = console.error } = {}) {
  if (args.length !== 1 || args[0].startsWith("-")) {
    stderr(USAGE);
    return 64;
  }
  try {
    const { path } = recordBase({ root, change: args[0] });
    stdout(path === null ? `no MODIFIED, REMOVED or RENAMED target in ${args[0]}, base.json not written` : `wrote ${repoPath(root, path)}`);
    return 0;
  } catch (error) {
    if (!(error instanceof DataError)) throw error;
    stderr(error.message);
    return 1;
  }
}
