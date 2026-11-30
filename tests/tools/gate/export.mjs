import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { GateError } from "./errors.mjs";
import { treeEntries } from "./fingerprint.mjs";
import { git } from "./git.mjs";

const SYMLINK = "120000";
const GITLINK = "160000";
const MAX_REPORTED = 10;

function filesBelow(dir, found = [], base = dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) filesBelow(full, found, base);
    else found.push(relative(base, full).split(sep).join("/"));
  }
  return found;
}

function blobIds(cwd, dir, entries) {
  const regular = entries.filter((entry) => entry.mode !== SYMLINK);
  const listed = git(cwd, ["hash-object", "--no-filters", "--stdin-paths"], {
    input: regular.map((entry) => join(dir, entry.path)).join("\n").concat("\n"),
  }).stdout.split("\n");
  const ids = new Map(regular.map((entry, index) => [entry.path, listed[index]]));
  for (const entry of entries.filter((item) => item.mode === SYMLINK)) {
    const target = readlinkSync(join(dir, entry.path));
    ids.set(entry.path, git(cwd, ["hash-object", "--stdin"], { input: target }).stdout.trim());
  }
  return ids;
}

export function exportDifferences(cwd, commit, dir) {
  const entries = treeEntries(cwd, commit);
  const unsupported = entries.find((entry) => entry.mode === GITLINK || entry.path.includes("\n"));
  if (unsupported) throw new GateError(`the tree holds an entry that cannot be exported and compared: ${unsupported.path}`);
  const onDisk = new Set(filesBelow(dir));
  const expected = new Set(entries.map((entry) => entry.path));
  const ids = blobIds(cwd, dir, entries.filter((entry) => onDisk.has(entry.path)));
  return [
    ...entries.filter((entry) => !onDisk.has(entry.path)).map((entry) => `missing from the export: ${entry.path}`),
    ...[...onDisk].filter((path) => !expected.has(path)).map((path) => `not in the tree: ${path}`),
    ...entries.filter((entry) => ids.has(entry.path) && ids.get(entry.path) !== entry.blob).map((entry) => `differs from the tree: ${entry.path}`),
  ];
}

export function exportCommit({ cwd, commit, parent = tmpdir() }) {
  const work = mkdtempSync(join(parent, "gate-export-"));
  const dir = join(work, "tree");
  const cleanup = () => rmSync(work, { recursive: true, force: true });
  try {
    mkdirSync(dir);
    const tarball = join(work, "tree.tar");
    git(cwd, ["archive", "--format=tar", "-o", tarball, commit]);
    const untar = spawnSync("tar", ["-x", "-f", tarball, "-C", dir], { encoding: "utf8" });
    if (untar.status !== 0) throw new GateError(`tar could not extract the export: ${untar.stderr.trim()}`);
    const differences = exportDifferences(cwd, commit, dir);
    if (differences.length > 0) {
      const shown = differences.slice(0, MAX_REPORTED).map((line) => `  ${line}`).join("\n");
      throw new GateError(`the git archive of ${commit.slice(0, 12)} does not match git ls-tree (${differences.length}):\n${shown}`);
    }
  } catch (error) {
    cleanup();
    throw error;
  }
  return { dir, cleanup };
}
