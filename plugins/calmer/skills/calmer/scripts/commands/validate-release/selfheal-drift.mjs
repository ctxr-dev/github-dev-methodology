import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { loadRows, validateRows } from "../../core/drift/contracts.mjs";
import { loadCopy, loadLimit, textsOf } from "../../core/drift/copy.mjs";
import { loadSinks } from "../../core/fs-atomic.mjs";

const SKILL = "plugins/calmer/skills/calmer";
const BANNED = /\b(?:probe|contract|surface|payload|hook|schema|mutation|introspection|signature|drift|json|graphql|sha|stderr|exit code)s?\b/i;
const CLAIMS = ["1 in 5 changes before harm", "1 in 5 after the first failure", "3 in 5", "Locks", "inline fallback check", "evals"];

const githubRows = (root) => JSON.parse(readFileSync(join(root, SKILL, "scripts/providers/github/contracts/github.json"), "utf8")).rows;
const allRows = (root) => [...loadRows(join(root, SKILL, "assets/contracts")), ...githubRows(root)];

function countDocuments(dir) {
  return readdirSync(dir, { withFileTypes: true }).reduce((total, entry) => total + (entry.isDirectory() ? countDocuments(join(dir, entry.name)) : entry.name.endsWith(".graphql") ? 1 : 0), 0);
}

function copyProblems(root) {
  const texts = [...textsOf(loadCopy(join(root, SKILL, "assets/drift-copy"))), ...allRows(root).flatMap((row) => [row.plain.what, row.plain.affects])];
  return texts.filter((text) => BANNED.test(text)).map((text) => `a user-visible text uses an internal word: ${text}`);
}

function limitProblems(root) {
  const limit = loadLimit(join(root, SKILL, "assets/drift-copy"));
  return CLAIMS.filter((claim) => !limit.includes(claim)).map((claim) => `the stated limit does not say: ${claim}`);
}

function sinkProblems(root) {
  const { kinds } = loadSinks(join(root, SKILL, "assets/sinks"));
  return ["drift-state", "drift-report"].filter((kind) => !kinds.has(kind)).map((kind) => `no sink file maps the kind ${kind}`);
}

export const checks = [
  { name: "selfheal-drift rows", run: (root) => validateRows(allRows(root), { root }) },
  { name: "selfheal-drift user-visible words", run: (root) => copyProblems(root) },
  { name: "selfheal-drift stated limit text", run: (root) => limitProblems(root) },
  { name: "selfheal-drift sink kinds", run: (root) => sinkProblems(root) },
  { name: "selfheal-drift documents", run: (root) => (countDocuments(join(root, SKILL, "assets/documents")) === 0 ? ["no shipped GraphQL document is found for the document check"] : []) },
];
