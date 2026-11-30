import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const UNITS_FOLDER = "openspec/plan-units";
export const COVERAGE_FOLDER = "openspec/coverage";

const MAPPING_KINDS = ["requirements", "history", "deferred"];
const LIST_FIELDS = [...MAPPING_KINDS, "decisions"];

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value) => typeof value === "string" && value.trim() !== "";
const isTextList = (value) => Array.isArray(value) && value.length > 0 && value.every(isText);

function readJsonFiles(root, folder, problems) {
  const dir = join(root, folder);
  if (!existsSync(dir)) {
    problems.push(`${folder} is missing`);
    return [];
  }
  return readdirSync(dir)
    .filter((entry) => entry.endsWith(".json"))
    .sort()
    .flatMap((entry) => {
      const file = `${folder}/${entry}`;
      try {
        return [{ file, data: JSON.parse(readFileSync(join(dir, entry), "utf8")) }];
      } catch {
        problems.push(`${file}: not valid JSON`);
        return [];
      }
    });
}

function unitsOf({ file, data }, problems) {
  if (!isObject(data) || !Array.isArray(data.units)) {
    problems.push(`${file}: must be an object with a "units" array`);
    return [];
  }
  return data.units.flatMap((unit, index) => {
    const valid = isObject(unit) && isText(unit.id) && (unit.text === undefined || typeof unit.text === "string");
    if (!valid) problems.push(`${file}: units[${index}] needs a string "id" and an optional string "text"`);
    return valid ? [{ id: unit.id, text: unit.text ?? "", file }] : [];
  });
}

function mappingProblem(entry) {
  if (!isObject(entry)) return "must be an object";
  if (!isText(entry.unit)) return 'needs a string "unit"';
  const malformed = LIST_FIELDS.find((field) => entry[field] !== undefined && !isTextList(entry[field]));
  if (malformed) return `has "${malformed}", which must be a non-empty list of strings`;
  const kinds = MAPPING_KINDS.filter((kind) => entry[kind] !== undefined);
  return kinds.length === 1 ? undefined : "must map to exactly one of requirements, history or deferred";
}

function mappingsOf({ file, data }, problems) {
  if (!isObject(data) || !Array.isArray(data.mappings)) {
    problems.push(`${file}: must be an object with a "mappings" array`);
    return [];
  }
  return data.mappings.flatMap((entry, index) => {
    const problem = mappingProblem(entry);
    if (problem) problems.push(`${file}: mappings[${index}] ${problem}`);
    return problem ? [] : [{ file, ...entry }];
  });
}

export function loadPlanUnits(root) {
  const problems = [];
  const units = readJsonFiles(root, UNITS_FOLDER, problems).flatMap((entry) => unitsOf(entry, problems));
  if (units.length === 0 && problems.length === 0) problems.push(`${UNITS_FOLDER} holds no plan unit`);
  return { units, problems };
}

export function loadMappings(root) {
  const problems = [];
  const mappings = readJsonFiles(root, COVERAGE_FOLDER, problems).flatMap((entry) => mappingsOf(entry, problems));
  return { mappings, problems };
}
