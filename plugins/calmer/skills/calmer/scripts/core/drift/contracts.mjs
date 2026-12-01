import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { commandAllowed, restAllowed } from "./allowlist.mjs";
import { resolveArgv } from "./exec-probe.mjs";

export const SURFACES = Object.freeze(["git", "gh", "claude", "codex", "omp", "github", "secrets"]);
export const KINDS = Object.freeze(["exec", "rest", "schema", "events", "data"]);
export const TIERS = Object.freeze(["session", "doctor", "runtime"]);
export const CLIENT_SURFACES = Object.freeze(["claude", "codex", "omp"]);
const FORM_OF = Object.freeze({ exec: "run", rest: "rest", schema: "schema", events: "events", data: "data" });
const FORMS = Object.values(FORM_OF);
const ID = /^[a-z]+\.[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DUMMY = "/dummy/path";
const SIGNATURES_FILE = "signatures.json";

const isText = (value) => typeof value === "string" && value.trim() !== "";

export function loadRows(contractsDir, read = readFileSync) {
  const names = readdirSync(contractsDir).filter((name) => name.endsWith(".json") && name !== SIGNATURES_FILE).sort();
  return names.flatMap((name) => JSON.parse(read(join(contractsDir, name), "utf8")).rows ?? []);
}

export const loadSignatures = (contractsDir, read = readFileSync) => JSON.parse(read(join(contractsDir, SIGNATURES_FILE), "utf8")).signatures;

function formProblems(row) {
  const own = FORM_OF[row.kind];
  const extra = FORMS.filter((form) => form !== own && row[form] !== undefined);
  if (row[own] === undefined) return [`${row.id}: kind ${row.kind} needs the field ${own}`];
  return extra.length > 0 ? [`${row.id}: kind ${row.kind} must not carry ${extra.join(", ")}`] : [];
}

function commandProblems(row) {
  if (row.kind === "exec") {
    const argv = Array.isArray(row.run) ? resolveArgv(row.run, new Proxy({}, { get: () => DUMMY })) : null;
    if (argv === null || !commandAllowed(argv).allowed) return [`${row.id}: command is not on the read-only list`];
  }
  if (row.kind === "rest" && !restAllowed("GET", row.rest?.path).allowed) return [`${row.id}: the path is not a plain read`];
  if (row.kind === "events" && !CLIENT_SURFACES.includes(row.client)) return [`${row.id}: an events row names its client`];
  if (row.kind === "schema" && !["documents", "mutations", "deprecations"].some((name) => row.schema?.[name] !== undefined)) return [`${row.id}: a schema row names what it reads`];
  if (row.kind === "data" && !isText(row.data?.source)) return [`${row.id}: a data row names its source`];
  return [];
}

function versionProblems(row) {
  const parse = row.expect?.version?.parse;
  if (parse === undefined) return [];
  try {
    const groups = new RegExp(`${parse}|`).exec("").length - 1;
    return groups === 1 ? [] : [`${row.id}: the version pattern needs one capture`];
  } catch {
    return [`${row.id}: the version pattern is not a pattern`];
  }
}

function rowProblems(row, root) {
  const problems = [];
  if (!ID.test(String(row.id))) problems.push(`${row.id}: the id must look like surface.name`);
  if (!SURFACES.includes(row.surface)) problems.push(`${row.id}: unknown surface ${row.surface}`);
  if (!KINDS.includes(row.kind)) problems.push(`${row.id}: unknown kind ${row.kind}`);
  if (!TIERS.includes(row.tier)) problems.push(`${row.id}: unknown tier ${row.tier}`);
  if (typeof row.lock !== "boolean") problems.push(`${row.id}: lock must be true or false`);
  if (CLIENT_SURFACES.includes(row.surface) && row.client !== row.surface) problems.push(`${row.id}: a client row names its client`);
  if (!isText(row.plain?.what) || !isText(row.plain?.affects)) problems.push(`${row.id}: plain-language text missing`);
  if (!/^https:\/\/\S+$/.test(String(row.changelog))) problems.push(`${row.id}: changelog link missing`);
  if (!Array.isArray(row.files)) problems.push(`${row.id}: files must be a list`);
  else if (root !== undefined) for (const file of row.files) if (!existsSync(join(root, file))) problems.push(`${row.id}: file ${file} does not exist`);
  if (KINDS.includes(row.kind)) problems.push(...formProblems(row), ...commandProblems(row), ...versionProblems(row));
  return problems;
}

export function validateRows(rows, { root } = {}) {
  const seen = new Set();
  const problems = [];
  for (const row of rows) {
    if (seen.has(row.id)) problems.push(`${row.id}: duplicate id`);
    seen.add(row.id);
    problems.push(...rowProblems(row, root));
  }
  return problems;
}

export const userTexts = (rows) => rows.flatMap((row) => [row.plain.what, row.plain.affects]);
