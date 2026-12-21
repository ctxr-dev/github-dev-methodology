import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { editProblems } from "./edits.mjs";
import { dataPaths, namesTitle, titlesOf } from "./titles.mjs";

export const NO_ROWS = "the table holds no mutant, so a pass would prove nothing";
const MUTANT_ID = /^M[1-9]\d*$/;
const ROW_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TEST_FILE = /^(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.mjs$/;
const KEYS = new Set(["id", "mutant", "defect", "killedBy", "edits"]);
const KILLER_KEYS = new Set(["file", "test", "timeout"]);

const isText = (value) => typeof value === "string" && value !== "";
const insideTree = (path) => isText(path) && TEST_FILE.test(path) && !path.split("/").some((part) => part === "..");
const declaresTimeout = (entry) => !("timeout" in entry) || entry.timeout === true;
const wellFormedKiller = (entry) => typeof entry === "object" && entry !== null && insideTree(entry.file) && isText(entry.test)
  && Object.keys(entry).every((key) => KILLER_KEYS.has(key)) && declaresTimeout(entry);

function killerProblems(killedBy) {
  if (!Array.isArray(killedBy) || killedBy.length === 0) return ["killedBy must list at least one named test"];
  return killedBy.every(wellFormedKiller) ? [] : ["killedBy must hold entries of a test file inside the tree and a part of a test name, and may add timeout: true"];
}

function editListProblems(edits) {
  if (!Array.isArray(edits) || edits.length === 0) return ["edits must list at least one edit"];
  return edits.flatMap((edit) => editProblems(edit).map((problem) => `edits: ${problem}`));
}

export function rowProblems(row, where = "row") {
  if (typeof row !== "object" || row === null || Array.isArray(row)) return [`${where} must be an object`];
  const found = [];
  if (!ROW_ID.test(row.id ?? "")) found.push("id must be lower-case words joined by dashes");
  if (!MUTANT_ID.test(row.mutant ?? "")) found.push("mutant must be the plan id, such as M29");
  if (!isText(row.defect)) found.push("defect must say what is broken");
  found.push(...killerProblems(row.killedBy), ...editListProblems(row.edits));
  for (const key of Object.keys(row)) if (!KEYS.has(key)) found.push(`unknown key "${key}"`);
  return found.map((problem) => `${where}: ${problem}`);
}

const canonical = (value) => {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
};

const shapeOf = (row) => JSON.stringify(canonical({ edits: row.edits, killedBy: row.killedBy.map((entry) => JSON.stringify(canonical(entry))).sort() }));

function sharedMutantProblems(rows) {
  const holders = new Map();
  for (const row of rows) {
    const families = holders.get(row.mutant) ?? new Map();
    if (!families.has(row.family)) families.set(row.family, row.id);
    holders.set(row.mutant, families);
  }
  return [...holders].filter(([, families]) => families.size > 1)
    .map(([mutant, families]) => `the mutant "${mutant}" is used in ${families.size} table files: ${[...families].map(([family, id]) => `${family} ("${id}")`).join(", ")}`);
}

export function tableProblems(rows) {
  if (rows.length === 0) return [NO_ROWS];
  const firstOfId = new Map();
  const firstOfShape = new Map();
  const twice = new Set();
  const twins = [];
  for (const row of rows) {
    if (firstOfId.has(row.id)) {
      twice.add(row.id);
      continue;
    }
    firstOfId.set(row.id, row);
    const shape = shapeOf(row);
    if (firstOfShape.has(shape)) twins.push(`the row "${row.id}" makes the same edits and names the same killers as "${firstOfShape.get(shape).id}"`);
    else firstOfShape.set(shape, row);
  }
  return [...[...twice].map((id) => `the id "${id}" is used by two rows`), ...twins, ...sharedMutantProblems(rows)];
}

export const mutantCount = (rows) => new Set(rows.map((row) => row.mutant)).size;

export function fileProblems(row, dir) {
  return row.killedBy.filter((entry) => !existsSync(join(dir, entry.file))).map((entry) => `${entry.file} does not exist`);
}

function dataOf(dir, file, source) {
  const named = dataPaths(source).flatMap((path) => [join(dir, path), join(dir, dirname(file), path)]);
  return named.filter((path) => existsSync(path) && statSync(path).isFile()).map((path) => readFileSync(path, "utf8")).join("\n");
}

function parsedFile(dir, file, parsed) {
  if (!parsed.has(file)) {
    const source = readFileSync(join(dir, file), "utf8");
    parsed.set(file, titlesOf(source, dataOf(dir, file, source)));
  }
  return parsed.get(file);
}

export function titleProblems(row, dir, parsed = new Map()) {
  return row.killedBy.filter((entry) => existsSync(join(dir, entry.file)) && !namesTitle(parsedFile(dir, entry.file, parsed), entry.test))
    .map((entry) => `${entry.file} has no test titled "${entry.test}"`);
}

const occurrences = (text, find) => text.split(find).length - 1;

function settle(texts, edit, dir) {
  const path = join(dir, edit.file);
  const current = texts.has(edit.file) ? texts.get(edit.file) : existsSync(path) ? readFileSync(path, "utf8") : null;
  if (typeof edit.create === "string") {
    if (current !== null) return `${edit.file}: the file exists already, so it cannot be created`;
    texts.set(edit.file, edit.create);
    return null;
  }
  if (edit.remove === true) {
    if (current === null) return `${edit.file}: the file does not exist, so it cannot be removed`;
    texts.set(edit.file, null);
    return null;
  }
  if (current === null) return `${edit.file}: the file does not exist`;
  const count = occurrences(current, edit.find);
  if (count !== 1) return `${edit.file}: the find text occurs ${count} times, and it must occur exactly once`;
  if (edit.replace === edit.find) return `${edit.file}: the replacement equals the find text, so nothing changes`;
  texts.set(edit.file, current.replace(edit.find, () => edit.replace));
  return null;
}

export function editTargetProblems(row, dir) {
  const texts = new Map();
  for (const edit of row.edits) {
    const problem = settle(texts, edit, dir);
    if (problem !== null) return [problem];
  }
  return [];
}

async function readFamily(dir, name) {
  const family = name.slice(0, -".mjs".length);
  let loaded;
  try {
    loaded = await import(pathToFileURL(join(dir, name)).href);
  } catch (error) {
    return { rows: [], problems: [`${name}: ${error.message}`] };
  }
  if (!Array.isArray(loaded.rows)) return { rows: [], problems: [`${name}: it must export an array named rows`] };
  const problems = loaded.rows.flatMap((row) => rowProblems(row, `${name} row ${row?.id ?? "?"}`));
  return { rows: problems.length > 0 ? [] : loaded.rows.map((row) => ({ ...row, family })), problems };
}

export async function loadTable(dir) {
  if (!existsSync(dir)) return { rows: [], problems: [`the table folder ${dir} does not exist`] };
  const names = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith(".mjs")).map((entry) => entry.name).sort();
  const rows = [];
  const problems = [];
  for (const name of names) {
    const family = await readFamily(dir, name);
    rows.push(...family.rows);
    problems.push(...family.problems);
  }
  problems.push(...tableProblems(rows));
  return { rows, problems };
}
