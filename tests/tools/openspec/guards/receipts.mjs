import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { listChanges, specFiles } from "../lib/changes.mjs";

export const name = "receipts";

const DIGEST = /^[0-9a-f]{64}$/;

export function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

export function listSpecDigests(root) {
  const digests = {};
  for (const { capability, file } of specFiles(join(root, "openspec", "specs"))) {
    digests[`specs/${capability}/spec.md`] = sha256(readFileSync(file));
  }
  return digests;
}

export function touchedSpecs(before, after) {
  const touched = { before: {}, after: {} };
  for (const path of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
    if (before[path] === after[path]) continue;
    if (path in before) touched.before[path] = before[path];
    if (path in after) touched.after[path] = after[path];
  }
  return touched;
}

export function changeDigests(changeDir) {
  const manifest = specFiles(join(changeDir, "specs"))
    .map(({ capability, file }) => ({ path: `${capability}/spec.md`, digest: sha256(readFileSync(file)) }))
    .sort((a, b) => (a.path < b.path ? -1 : 1))
    .map(({ path, digest }) => `${digest}  ${path}\n`)
    .join("");
  const digests = { delta: sha256(manifest) };
  const basePath = join(changeDir, "base.json");
  if (existsSync(basePath)) digests.base = sha256(readFileSync(basePath));
  return digests;
}

export function buildReceipt({ change, openspec, time, delta, base, checks, specsBefore, specsAfter }) {
  const { before, after } = touchedSpecs(specsBefore, specsAfter);
  return {
    change, openspec, time, delta, ...(base === undefined ? {} : { base }), checks, before, after,
  };
}

export function receiptPath(root, change) {
  return join(root, "openspec", "receipts", `${change}.json`);
}

export function writeReceipt(root, receipt) {
  mkdirSync(join(root, "openspec", "receipts"), { recursive: true });
  writeFileSync(receiptPath(root, receipt.change), `${JSON.stringify(receipt, null, 2)}\n`);
}

function isDigest(value) {
  return typeof value === "string" && DIGEST.test(value);
}

function isDigestMap(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && Object.entries(value).every(([path, digest]) => path.startsWith("specs/") && isDigest(digest));
}

const FIELD_RULES = [
  ["openspec", (value) => typeof value === "string" && value.length > 0, "must be a version string"],
  ["time", (value) => typeof value === "string" && !Number.isNaN(Date.parse(value)), "must be an ISO time"],
  ["delta", isDigest, "must be a sha256 digest"],
  ["checks", (value) => Array.isArray(value) && value.every((item) => typeof item === "string"), "must be a list of check names"],
  ["before", isDigestMap, "must map spec paths to sha256 digests"],
  ["after", isDigestMap, "must map spec paths to sha256 digests"],
];

function shapeProblems(change, receipt) {
  const problems = [];
  if (receipt.change !== change) problems.push(`names the change ${receipt.change}`);
  for (const [field, valid, message] of FIELD_RULES) {
    if (!valid(receipt[field])) problems.push(`${field} ${message}`);
  }
  if ("base" in receipt && !isDigest(receipt.base)) problems.push("base must be a sha256 digest");
  return problems;
}

function readReceipt(root, file) {
  const change = file.slice(0, -".json".length);
  try {
    const receipt = JSON.parse(readFileSync(join(root, "openspec", "receipts", file), "utf8"));
    if (receipt === null || typeof receipt !== "object") return { change, problems: ["is not a JSON object"] };
    return { change, receipt, problems: shapeProblems(change, receipt) };
  } catch {
    return { change, problems: ["not valid JSON"] };
  }
}

function readReceipts(root) {
  const dir = join(root, "openspec", "receipts");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((file) => file.endsWith(".json")).sort().map((file) => readReceipt(root, file));
}

function folderFailures(archived, receipts) {
  const failures = [];
  const seen = new Set();
  for (const { id } of archived) {
    if (seen.has(id)) failures.push(`change ${id} is archived twice`);
    seen.add(id);
    if (!receipts.some((entry) => entry.change === id)) failures.push(`archived change ${id} has no receipt`);
  }
  for (const { change } of receipts) {
    if (!seen.has(change)) failures.push(`receipt ${change} has no archived change`);
  }
  return failures;
}

function digestFailures(change, receipt, dir) {
  const failures = [];
  const actual = changeDigests(dir);
  if (actual.delta !== receipt.delta) failures.push(`receipt ${change}: the digest of the delta files differs from the archived files`);
  if (actual.base !== undefined && receipt.base === undefined) {
    failures.push(`receipt ${change}: base.json exists and the receipt records no base digest`);
  } else if (actual.base === undefined && receipt.base !== undefined) {
    failures.push(`receipt ${change}: the receipt records a base digest and base.json is missing`);
  } else if (actual.base !== receipt.base) {
    failures.push(`receipt ${change}: the digest of base.json differs from the archived file`);
  }
  return failures;
}

function archivedFailures(archived, receipts) {
  const failures = [];
  for (const { change, receipt, problems } of receipts) {
    failures.push(...problems.map((problem) => `receipt ${change}: ${problem}`));
    const folder = archived.find((entry) => entry.id === change);
    if (receipt && problems.length === 0 && folder) failures.push(...digestFailures(change, receipt, folder.dir));
  }
  return failures;
}

function describeDigest(digest) {
  return digest === undefined ? "absent" : digest.slice(0, 12);
}

function chainState(receipts) {
  const ordered = receipts
    .filter((entry) => entry.receipt && entry.problems.length === 0)
    .sort((a, b) => Date.parse(a.receipt.time) - Date.parse(b.receipt.time) || (a.change < b.change ? -1 : 1));
  const state = new Map();
  const failures = [];
  for (const { change, receipt } of ordered) {
    for (const path of new Set([...Object.keys(receipt.before), ...Object.keys(receipt.after)])) {
      if (receipt.before[path] !== state.get(path)) {
        failures.push(
          `broken chain: receipt ${change} says ${path} was ${describeDigest(receipt.before[path])} before it, `
          + `but the receipts ahead of it leave it ${describeDigest(state.get(path))}`,
        );
      }
    }
    for (const path of Object.keys(receipt.before)) state.delete(path);
    for (const [path, digest] of Object.entries(receipt.after)) state.set(path, digest);
  }
  return { state, failures };
}

function treeFailures(root, state) {
  const failures = [];
  const current = listSpecDigests(root);
  for (const [path, digest] of Object.entries(current)) {
    if (state.get(path) !== digest) {
      failures.push(`${path}: its digest is held by no receipt (file ${describeDigest(digest)}, latest receipt ${describeDigest(state.get(path))})`);
    }
  }
  for (const path of state.keys()) {
    if (!(path in current)) failures.push(`${path}: a receipt holds it and the file is missing`);
  }
  return failures;
}

export async function check({ root }) {
  const { archived } = listChanges(root);
  const receipts = readReceipts(root);
  const { state, failures: chainFailures } = chainState(receipts);
  return [
    ...folderFailures(archived, receipts),
    ...archivedFailures(archived, receipts),
    ...chainFailures,
    ...treeFailures(root, state),
  ];
}
