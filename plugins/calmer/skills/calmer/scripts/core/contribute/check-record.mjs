import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repoLayerDir } from "../paths.mjs";
import { UPSTREAM } from "./record.mjs";

export const CHECK_STEPS = Object.freeze(["unit", "e2e", "openspec", "mutate", "e2e:clients", "e2e:live", "plugin"]);
const ABSENT_ALLOWED = Object.freeze(["e2e", "mutate"]);
const UNAVAILABLE_ALLOWED = Object.freeze(["e2e:clients", "e2e:live"]);
const UNAVAILABLE_PREFIX = "unavailable: ";
const RELEASE_RECORD = "evidence/release.json";
const RECORD_VERSION = 1;
const NO_RECORD = "no record covers this tree";

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isReason = (value) => typeof value === "string" && value !== "";
const byPath = (a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

export function treeFingerprint(git, cwd, commit) {
  const listed = git.run(cwd, ["ls-tree", "-r", "-z", commit]);
  if (listed.status !== 0) throw new Error(`calmer: git could not list the tree of ${commit}`);
  const entries = listed.stdout.split("\0").filter(Boolean).map((line) => {
    const tab = line.indexOf("\t");
    const [mode, , blob] = line.slice(0, tab).split(" ");
    return { mode, blob, path: line.slice(tab + 1) };
  });
  const hash = createHash("sha256");
  for (const { mode, blob, path } of entries.filter((entry) => entry.path !== RELEASE_RECORD).sort(byPath)) hash.update(`${mode} ${blob} ${path}\0`);
  return hash.digest("hex");
}

const isUnavailable = (name, reason) => UNAVAILABLE_ALLOWED.includes(name) && reason.startsWith(UNAVAILABLE_PREFIX);

function readRecordFile(path) {
  try {
    const value = JSON.parse(readFileSync(path, "utf8"));
    return isObject(value) ? value : null;
  } catch {
    return null;
  }
}

function stepOf(name, entries) {
  const entry = entries.find((item) => isObject(item) && item.name === name);
  if (entry === undefined) return { name, state: "missing", reason: `the record has no ${name} step` };
  if (isReason(entry.notRun)) return { name, state: isUnavailable(name, entry.notRun) ? "unavailable" : "notRun", reason: entry.notRun };
  if (isReason(entry.absent)) return ABSENT_ALLOWED.includes(name) ? { name, state: "absent", reason: entry.absent } : { name, state: "notRun", reason: `absent: ${entry.absent}` };
  const { total, failed, skipped } = entry;
  if (![total, failed, skipped].every(Number.isInteger)) return { name, state: "missing", reason: `the ${name} step has no counts` };
  return { name, state: "ran", total, failed, skipped };
}

function problemsOf(step) {
  if (step.state !== "ran") return [];
  return [
    ...(step.total === 0 ? [`${step.name}: ran no test`] : []),
    ...(step.failed > 0 ? [`${step.name}: ${step.failed} failed`] : []),
    ...(step.skipped > 0 ? [`${step.name}: ${step.skipped} skipped`] : []),
  ];
}

export function readCheckRecord({ git, cwd, head, home }) {
  const treeId = treeFingerprint(git, cwd, head);
  const record = readRecordFile(join(repoLayerDir(home, UPSTREAM), "evidence", `${treeId}.json`));
  if (record === null || record.v !== RECORD_VERSION || record.fingerprint !== treeId || !Array.isArray(record.check)) {
    return { found: false, complete: false, treeId, steps: [], notRun: [{ name: "check", reason: NO_RECORD }], problems: [] };
  }
  const steps = CHECK_STEPS.map((name) => stepOf(name, record.check));
  const notRun = steps.filter((step) => ["notRun", "missing", "unavailable"].includes(step.state)).map(({ name, reason }) => ({ name, reason }));
  const problems = steps.flatMap(problemsOf);
  const blocked = steps.some((step) => step.state === "notRun" || step.state === "missing");
  return { found: true, complete: !blocked && problems.length === 0, treeId, steps, notRun, problems };
}

function stepLine(step) {
  if (step.state === "ran") return `${step.name}: ${step.total} run, ${step.failed} failed, ${step.skipped} skipped`;
  if (step.state === "absent") return `${step.name}: absent (${step.reason})`;
  return `${step.name}: not run (${step.reason})`;
}

export const recordLines = (found) => (found.found ? found.steps.map(stepLine) : [`check: not run (${NO_RECORD})`]);

export const recordBlock = (found) => [`tree id: ${found.treeId}`, ...recordLines(found)].join("\n");
