import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { readSpecs } from "../lib/spec-inventory.mjs";
import { referencesIn } from "../lib/spec-refs.mjs";

export const name = "refs";

const FIXTURE_FILE = /\.jsonl?$/;

function entryKind(root, path) {
  try {
    return statSync(join(root, path)).isDirectory() ? "directory" : "file";
  } catch {
    return undefined;
  }
}

function parseFixture(text, path) {
  try {
    if (!path.endsWith(".jsonl")) return [JSON.parse(text)];
    return text.split("\n").filter((line) => line.trim() !== "").map((line) => JSON.parse(line));
  } catch {
    return undefined;
  }
}

function hasId(node, id) {
  if (Array.isArray(node)) return node.some((item) => hasId(item, id));
  if (node === null || typeof node !== "object") return false;
  return node.id === id || Object.values(node).some((value) => hasId(value, id));
}

function fixtureProblem(root, { path, fragment }) {
  if (entryKind(root, path) !== "file") return `${path} does not exist`;
  const entries = parseFixture(readFileSync(join(root, path), "utf8"), path);
  if (entries === undefined) return `${path} is not valid JSON`;
  return hasId(entries, fragment) ? undefined : `no entry with id "${fragment}"`;
}

function referenceProblem(root, reference) {
  const { path, directory, fragment } = reference;
  if (fragment !== "" && FIXTURE_FILE.test(path)) {
    const problem = fixtureProblem(root, reference);
    return problem && `fixture ${path}#${fragment}: ${problem}`;
  }
  const expected = directory ? "directory" : "file";
  return entryKind(root, path) === expected ? undefined : `path ${path} does not exist`;
}

function docFindings(root, { file, doc }) {
  return referencesIn(doc).flatMap((reference) => {
    const problem = referenceProblem(root, reference);
    return problem ? [`${file}:${reference.line}: ${problem}`] : [];
  });
}

export async function check({ root, change }) {
  const { main, active } = readSpecs(root);
  const docs = [...main];
  if (change !== undefined) {
    const own = active.find(({ id }) => id === change);
    if (!own) return [`openspec/changes/${change} does not exist`];
    docs.push(...own.deltas);
  }
  return docs.flatMap((entry) => docFindings(root, entry));
}
