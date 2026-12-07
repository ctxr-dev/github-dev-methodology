import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FolderError } from "../../core/data.mjs";
import { REVIEW_REASONS } from "../../core/ports.mjs";
import { SIGNAL_TABLE, STATES } from "../../core/outcomes.mjs";
import { loadPostedData } from "../../core/posted-text.mjs";

const SKILL = "plugins/calmer/skills/calmer";
const POSTED = SKILL + "/assets/posted";
const ROWS = ["review.mode", "review.timeout_min", "review.round_cap", "review.severity_map"];
const HOST_WORDS = /action_required|startup_failure|mergeStateStatus|reviewDecision|authorAssociation|\bgh\b/;

function readJson(root, path) {
  const full = join(root, path);
  return existsSync(full) ? JSON.parse(readFileSync(full, "utf8")) : null;
}

function registryProblems(root) {
  const rows = readJson(root, SKILL + "/assets/registry/review.json");
  if (!Array.isArray(rows)) return [SKILL + "/assets/registry/review.json must be a list of rows"];
  const ids = rows.map((row) => row?.id);
  return [...ROWS.filter((id) => !ids.includes(id)).map((id) => "the row " + id + " is missing"), ...ids.filter((id) => !ROWS.includes(id)).map((id) => "the row " + id + " is not a review row")];
}

function copyProblems(root) {
  const sentences = readJson(root, SKILL + "/assets/outcome-copy/reasons.json");
  if (sentences === null) return [SKILL + "/assets/outcome-copy/reasons.json is missing"];
  return [...REVIEW_REASONS.filter((reason) => typeof sentences[reason] !== "string").map((reason) => "the reason " + reason + " has no sentence"), ...Object.keys(sentences).filter((reason) => !REVIEW_REASONS.includes(reason)).map((reason) => "the sentence for " + reason + " belongs to no reason")];
}

function tableProblems() {
  const bad = SIGNAL_TABLE.filter((row) => row.state !== null && !STATES.includes(row.state)).map((row) => "the outcome table row " + row.signal + " has the unknown state " + row.state);
  const host = SIGNAL_TABLE.filter((row) => HOST_WORDS.test(JSON.stringify({ signal: row.signal, match: row.match }))).map((row) => "the outcome table row " + row.signal + " names a host word");
  return [...bad, ...host];
}

function styleProblems(root) {
  try {
    const { style } = loadPostedData(join(root, POSTED));
    return ["reply", "contribution"].filter((name) => style.rules[name] === undefined).map((name) => "the posted-text rule set " + name + " is missing");
  } catch (error) {
    if (error instanceof FolderError) return error.problems.map((problem) => POSTED + ": " + problem);
    throw error;
  }
}

export const checks = Object.freeze([
  { name: "outcomes-attention: the review registry rows", run: registryProblems },
  { name: "outcomes-attention: one sentence for every reason", run: copyProblems },
  { name: "outcomes-attention: the outcome table is data without host words", run: tableProblems },
  { name: "outcomes-attention: the posted-text rule sets", run: styleProblems },
]);
