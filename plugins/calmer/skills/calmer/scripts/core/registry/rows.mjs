import { compileSchema } from "../data.mjs";

export const ROW_FIELDS = Object.freeze(["id", "type", "layers", "default", "requires", "since", "category", "profile_derived", "per_reviewer", "yield", "copy"]);
export const OPTIONAL_FIELDS = Object.freeze(["sessionContext"]);
export const RETIRED_FIELDS = Object.freeze(["aliases", "deprecated", "keys_version"]);
export const LAYERS = Object.freeze(["global", "org", "repo"]);
export const TYPE_NAMES = Object.freeze(["boolean", "integer", "number", "string", "array", "object"]);
export const RESERVED_GROUPS = Object.freeze(["metrics"]);

const ID = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)*$/;
const CATEGORY = /^[a-z][a-z0-9-]*$/;
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const isFlag = (value) => typeof value === "boolean";

export function schemaOf(type) {
  const schema = typeof type === "string" ? { type } : type;
  return compileSchema(schema);
}

function checkType(type, where) {
  if (typeof type === "string") return TYPE_NAMES.includes(type) ? [] : [`${where}: the field type names ${type}, which is not one of ${TYPE_NAMES.join(", ")}`];
  if (!isObject(type)) return [`${where}: the field type must be a type name or a schema object`];
  try {
    compileSchema(type);
    return [];
  } catch (error) {
    return [`${where}: the field type is not a valid schema: ${error.message}`];
  }
}

function checkLayers(layers, where) {
  if (!Array.isArray(layers) || layers.length === 0) return [`${where}: the field layers must be a non-empty array`];
  const bad = layers.filter((layer) => !LAYERS.includes(layer));
  if (bad.length > 0) return [`${where}: the field layers names ${bad.join(", ")}, which is not one of ${LAYERS.join(", ")}`];
  return new Set(layers).size === layers.length ? [] : [`${where}: the field layers repeats a layer`];
}

function checkValue(field, value, type, where) {
  const found = schemaOf(type)(value);
  return found.length === 0 ? [] : [`${where}: the field ${field} does not satisfy type: ${found.join("; ")}`];
}

function checkShape(row, where) {
  const problems = [];
  if (typeof row.id !== "string" || !ID.test(row.id)) problems.push(`${where}: the field id must be dotted lower-case words`);
  else if (RESERVED_GROUPS.includes(row.id.split(".")[0])) problems.push(`${where}: the key group ${row.id.split(".")[0]} does not exist in v2.0.0`);
  problems.push(...checkLayers(row.layers, where));
  if (!Array.isArray(row.requires) || row.requires.some((name) => typeof name !== "string" || name === "")) problems.push(`${where}: the field requires must be an array of capability names`);
  if (!Number.isInteger(row.since) || row.since < 1) problems.push(`${where}: the field since must be a plain integer stamp of 1 or more`);
  if (typeof row.category !== "string" || !CATEGORY.test(row.category)) problems.push(`${where}: the field category must be a lower-case name`);
  for (const field of ["profile_derived", "per_reviewer"]) if (!isFlag(row[field])) problems.push(`${where}: the field ${field} must be true or false`);
  if ("sessionContext" in row && !isFlag(row.sessionContext)) problems.push(`${where}: the field sessionContext must be true or false`);
  if (row.copy !== null && (typeof row.copy !== "string" || row.copy === "")) problems.push(`${where}: the field copy must be null or a non-empty string`);
  return problems;
}

export function checkRow(row, where) {
  if (!isObject(row)) return [`${where}: a row must be an object`];
  const problems = RETIRED_FIELDS.filter((field) => field in row).map((field) => `${where}: the field ${field} does not exist in v2.0.0`);
  const known = new Set([...ROW_FIELDS, ...OPTIONAL_FIELDS, ...RETIRED_FIELDS]);
  for (const field of Object.keys(row)) if (!known.has(field)) problems.push(`${where}: unknown field ${field}`);
  for (const field of ROW_FIELDS) if (!(field in row)) problems.push(`${where}: the field ${field} is missing`);
  if (problems.length > 0) return problems;
  const shape = checkShape(row, where);
  const typed = checkType(row.type, where);
  if (typed.length > 0) return [...shape, ...typed];
  problems.push(...shape, ...checkValue("default", row.default, row.type, where));
  if (row.yield !== null) problems.push(...checkValue("yield", row.yield, row.type, where));
  return problems;
}

export function rowsOf(registry) {
  if (registry instanceof Map) return registry;
  if (registry?.rows instanceof Map) return registry.rows;
  if (Array.isArray(registry)) return new Map(registry.map((row) => [row.id, row]));
  throw new Error("calmer: a registry must be a Map of rows, a list of rows or a loaded registry");
}
