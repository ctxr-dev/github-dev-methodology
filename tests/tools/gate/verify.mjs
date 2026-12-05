import { readFileSync } from "node:fs";

export const MIN_NODE = "22.22.3";
export const RECORD_VERSION = 1;
export const SECTION_NAMES = ["check", "matrix", "e2e-live", "e2e-clients", "evals"];
export const CHECK_STEPS = ["unit", "e2e", "openspec", "mutate", "e2e:clients", "e2e:live", "plugin"];
export const ABSENT_ALLOWED = ["e2e", "mutate"];
export const UNAVAILABLE_PREFIX = "unavailable: ";
export const UNAVAILABLE_ALLOWED = [];

const images = JSON.parse(readFileSync(new URL("./images.json", import.meta.url), "utf8"));
export const MATRIX_LEGS = ["macos", ...Object.keys(images.images)];

const REQUIRED_NAMES = { check: CHECK_STEPS, matrix: MATRIX_LEGS };
const HEX64 = /^[0-9a-f]{64}$/;
const isCount = (value) => Number.isInteger(value) && value >= 0;
const isReason = (value) => typeof value === "string" && value !== "";

export function nodeAtLeast(actual, minimum = MIN_NODE) {
  const have = String(actual).split(".").map(Number);
  const need = minimum.split(".").map(Number);
  for (let index = 0; index < need.length; index += 1) {
    const difference = (have[index] ?? 0) - need[index];
    if (difference !== 0) return difference > 0;
  }
  return true;
}

export function entryShapeProblems(entry) {
  if (typeof entry !== "object" || entry === null || !isReason(entry.name)) return ["an entry has no name"];
  const { name, total, failed, skipped, notRun, absent } = entry;
  if (notRun !== undefined) return isReason(notRun) ? [] : [`${name}: notRun needs a reason`];
  if (absent !== undefined) return isReason(absent) ? [] : [`${name}: absent needs a reason`];
  return [total, failed, skipped].every(isCount) ? [] : [`${name}: total, failed and skipped must be counts`];
}

function notRunProblems({ name, notRun }, { release, unavailableAllowed }) {
  const unavailable = notRun.startsWith(UNAVAILABLE_PREFIX) ? notRun.slice(UNAVAILABLE_PREFIX.length) : "";
  if (unavailable === "") return [`${name}: not run (${notRun})`];
  if (release && !unavailableAllowed.includes(name)) return [`${name}: unavailable (${unavailable}), and a release needs every step to run`];
  return [];
}

export function entryProblems(entry, { section = "check", release = false, unavailableAllowed = UNAVAILABLE_ALLOWED } = {}) {
  const shape = entryShapeProblems(entry);
  if (shape.length > 0) return shape;
  const { name, total, failed, skipped, notRun, absent } = entry;
  if (notRun !== undefined) return notRunProblems(entry, { release, unavailableAllowed });
  if (absent !== undefined) {
    if (release) return [`${name}: absent (${absent}), and a release needs every step`];
    if (section !== "check" || !ABSENT_ALLOWED.includes(name)) return [`${name}: only ${ABSENT_ALLOWED.join(" and ")} of check may be absent`];
    return [];
  }
  return [
    ...(total === 0 ? [`${name}: ran no test`] : []),
    ...(failed > 0 ? [`${name}: ${failed} failed`] : []),
    ...(skipped > 0 ? [`${name}: ${skipped} skipped`] : []),
  ];
}

export function sectionProblems(record, section, release) {
  const entries = record[section];
  if (!Array.isArray(entries) || entries.length === 0) return [`${section}: no section in the record`];
  const names = entries.map((entry) => entry?.name);
  const duplicated = names.filter((name, index) => names.indexOf(name) !== index);
  const missing = (REQUIRED_NAMES[section] ?? []).filter((name) => !names.includes(name));
  return [
    ...duplicated.map((name) => `${section}: ${name} is listed twice`),
    ...missing.map((name) => `${section}: ${name} is missing`),
    ...entries.flatMap((entry) => entryProblems(entry, { section, release }).map((problem) => `${section}: ${problem}`)),
  ];
}

export function verify({ record, fingerprint, release = false }) {
  if (typeof record !== "object" || record === null) return { ok: false, problems: ["no record covers this tree"] };
  const problems = [];
  if (record.v !== RECORD_VERSION) problems.push(`the record has version ${record.v}, not ${RECORD_VERSION}`);
  if (record.fingerprint !== fingerprint) problems.push("the record is for another tree: its fingerprint differs");
  if (!HEX64.test(String(record.gateDigest))) problems.push("the record has no gateDigest");
  if (!nodeAtLeast(record.node ?? "0")) problems.push(`the record ran on Node ${record.node}, below ${MIN_NODE}`);
  for (const section of release ? SECTION_NAMES : ["check"]) problems.push(...sectionProblems(record, section, release));
  return { ok: problems.length === 0, problems };
}
