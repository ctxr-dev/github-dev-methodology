import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DataError } from "./data-error.mjs";
import { normalizePrefix } from "./path-prefix.mjs";
import { needCycleProblems } from "./need-cycles.mjs";

const FOLDER = "openspec/ownership";
const LISTS_FILE = "_lists.json";
const CHANGE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CAPABILITY = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)+$/;

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isStringList = (value) => Array.isArray(value) && value.every((item) => typeof item === "string" && item !== "");
const isWave = (value) => Number.isInteger(value) || (typeof value === "string" && value !== "");

function readJson(root, file, problems) {
  const full = join(root, file);
  if (!existsSync(full)) {
    problems.push(`${file} is missing`);
    return undefined;
  }
  try {
    return JSON.parse(readFileSync(full, "utf8"));
  } catch {
    problems.push(`${file}: not valid JSON`);
    return undefined;
  }
}

function checked(file, problems, normalize, values) {
  const kept = [];
  for (const value of values) {
    try {
      kept.push(normalize(value));
    } catch (error) {
      problems.push(`${file}: ${error.message}`);
    }
  }
  return kept;
}

function capabilityOf(value) {
  if (!CAPABILITY.test(value)) throw new Error(`capability "${value}" is not <area>/<capability>`);
  return value;
}

function parseChange(id, data, file, problems) {
  if (!isObject(data)) {
    problems.push(`${file}: must be a JSON object`);
    return undefined;
  }
  const entry = { id, capabilities: [], prefixes: [], wave: data.wave, needs: [] };
  if (isStringList(data.capabilities)) entry.capabilities = checked(file, problems, capabilityOf, data.capabilities);
  else problems.push(`${file}: capabilities must be an array of <area>/<capability> ids`);
  if (isStringList(data.prefixes)) entry.prefixes = checked(file, problems, normalizePrefix, data.prefixes);
  else problems.push(`${file}: prefixes must be an array of repo paths`);
  if (!isWave(data.wave)) problems.push(`${file}: wave must be an integer or a non-empty string`);
  if (isStringList(data.needs)) entry.needs = [...data.needs];
  else problems.push(`${file}: needs must be an array of change ids`);
  if (entry.needs.includes(id)) problems.push(`${file}: needs lists the change itself`);
  return entry;
}

function parseHandoff(entry, index, known, file, problems) {
  const label = `${file}: handoff[${index}]`;
  if (!isObject(entry) || !["path", "from", "to", "after"].every((key) => typeof entry[key] === "string")) {
    problems.push(`${label} must be {path, from, to, after} with string values`);
    return undefined;
  }
  const parsed = { path: undefined, from: entry.from, to: entry.to, after: entry.after };
  [parsed.path] = checked(label, problems, normalizePrefix, [entry.path]);
  for (const key of ["from", "to", "after"]) {
    if (!known.has(entry[key])) problems.push(`${label} ${key} names unknown change "${entry[key]}"`);
  }
  if (entry.from === entry.to) problems.push(`${label} from and to must differ`);
  return parsed;
}

function parseLists(data, known, file, problems) {
  const lists = { handoff: [], ownerMerge: [] };
  if (data === undefined) return lists;
  if (!isObject(data)) {
    problems.push(`${file}: must be a JSON object`);
    return lists;
  }
  if (Array.isArray(data.handoff)) {
    lists.handoff = data.handoff.map((entry, index) => parseHandoff(entry, index, known, file, problems)).filter(Boolean);
  } else problems.push(`${file}: handoff must be an array`);
  if (isStringList(data.ownerMerge)) lists.ownerMerge = [...data.ownerMerge];
  else problems.push(`${file}: ownerMerge must be an array of path patterns`);
  return lists;
}

function changeFiles(folder, problems) {
  const names = readdirSync(folder).filter((name) => name.endsWith(".json")).sort();
  return names.filter((name) => {
    if (name === LISTS_FILE) return false;
    const id = name.slice(0, -".json".length);
    if (id.startsWith("_")) problems.push(`${FOLDER}/${name}: only ${LISTS_FILE} may start with an underscore`);
    else if (!CHANGE_ID.test(id)) problems.push(`${FOLDER}/${name}: file name is not a kebab-case change id`);
    else return true;
    return false;
  });
}

function readChange(root, id, problems) {
  const file = `${FOLDER}/${id}.json`;
  const data = readJson(root, file, problems);
  return data === undefined ? undefined : parseChange(id, data, file, problems);
}

export function loadOwnershipFile(root, id) {
  const problems = [];
  const entry = readChange(root, id, problems);
  if (problems.length > 0) throw new DataError(problems);
  return entry;
}

export function parseOwnershipText(id, text) {
  const file = `${FOLDER}/${id}.json`;
  const problems = [];
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    problems.push(`${file}: not valid JSON`);
  }
  const entry = data === undefined ? undefined : parseChange(id, data, file, problems);
  if (problems.length > 0) throw new DataError(problems);
  return entry;
}

export function loadOwnership(root) {
  const folder = join(root, FOLDER);
  if (!existsSync(folder)) throw new DataError([`${FOLDER} is missing`]);
  const problems = [];
  const files = changeFiles(folder, problems);
  const known = new Set(files.map((name) => name.slice(0, -".json".length)));
  const changes = new Map();
  for (const id of known) {
    const entry = readChange(root, id, problems);
    if (!entry) continue;
    for (const need of entry.needs) {
      if (!known.has(need)) problems.push(`${FOLDER}/${id}.json: needs names unknown change "${need}"`);
    }
    changes.set(id, entry);
  }
  problems.push(...needCycleProblems(changes, FOLDER));
  if (known.size === 0) problems.push(`${FOLDER}: no ownership file found`);
  const listsFile = `${FOLDER}/${LISTS_FILE}`;
  const lists = parseLists(readJson(root, listsFile, problems), known, listsFile, problems);
  if (problems.length > 0) throw new DataError(problems);
  return { changes, lists };
}
