import { join } from "node:path";
import { ON_DISK_VERSION } from "../fs-atomic.mjs";
import { repoId } from "../identity.mjs";
import { repoLayerDir, safeSegment } from "../paths.mjs";
import { LAYERS, rowsOf, schemaOf } from "../registry/rows.mjs";

export const LAYER_KIND = "config-layer";
const BASE_FIELDS = Object.freeze(["v", "scope", "set"]);
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

export class ConfigError extends Error {
  constructor(message, kind = "state") {
    super(`calmer: ${message}`);
    this.name = "ConfigError";
    this.kind = kind;
  }
}

export const usageError = (message) => new ConfigError(message, "usage");

export function layerPath(home, scope, identity) {
  if (scope === "global") return join(home, "config.json");
  if (scope === "org") {
    if (identity.host === "local") throw usageError("a repository with no origin has no organization layer");
    return join(home, "orgs", safeSegment(identity.host), safeSegment(identity.owner), "config.json");
  }
  if (scope === "repo") return join(repoLayerDir(home, identity), "config.json");
  throw usageError(`"${scope}" is not a scope: use ${LAYERS.join(", ")}`);
}

export function stampOf(scope, identity) {
  if (scope === "global") return "global";
  if (scope === "org") return `org:${identity.host}/${identity.owner}`;
  if (scope === "repo") return `repo:${repoId(identity)}`;
  throw usageError(`"${scope}" is not a scope: use ${LAYERS.join(", ")}`);
}

export const emptyLayer = (scope, identity) => ({ v: ON_DISK_VERSION, scope: stampOf(scope, identity), set: {}, ...(scope === "repo" ? { active: false } : {}) });

export function describeProblems(row, key, problems) {
  if (isObject(row.type) && Array.isArray(row.type.enum)) return `${key} must be one of ${row.type.enum.join(", ")}`;
  return `${key}: ${problems.join("; ")}`;
}

function checkEntry(rows, scope, key, value, fail) {
  const row = rows.get(key);
  if (row === undefined) throw fail(`the key ${key} is not in the registry`);
  if (key === "active") throw fail("active lives beside set, not inside it");
  if (!row.layers.includes(scope)) throw fail(`the key ${key} may live only on ${row.layers.join(", ")}`);
  const problems = schemaOf(row.type)(value);
  if (problems.length > 0) throw fail(describeProblems(row, key, problems));
}

export function checkLayerDoc(doc, { scope, stamp, path, registry }) {
  const fail = (text) => new ConfigError(`${path}: ${text}`);
  if (!isObject(doc)) throw fail("a layer file must be an object");
  const allowed = scope === "repo" ? [...BASE_FIELDS, "active"] : BASE_FIELDS;
  for (const field of Object.keys(doc)) {
    if (field === "keys_version") throw fail("a layer file carries no keys_version");
    if (!allowed.includes(field)) throw fail(`unknown field ${field}${field === "active" ? ": only the repository file holds active" : ""}`);
  }
  if (doc.v !== ON_DISK_VERSION) throw fail(`v must be ${ON_DISK_VERSION}`);
  if (doc.scope !== stamp) throw fail(`the scope stamp "${doc.scope}" does not match its path, which needs "${stamp}"`);
  if (!isObject(doc.set)) throw fail("set must be an object");
  if (scope === "repo" && typeof doc.active !== "boolean") throw fail("active must be true or false");
  const rows = rowsOf(registry);
  for (const [key, value] of Object.entries(doc.set)) checkEntry(rows, scope, key, value, fail);
  return doc;
}

export function readLayer({ home, scope, identity, atomic, registry }) {
  const path = layerPath(home, scope, identity);
  const read = atomic.readKind(LAYER_KIND, path);
  if (read.status === "missing") return undefined;
  if (read.status === "corrupt") throw new ConfigError(`${path} is not valid JSON and was moved to ${read.movedTo}`);
  return checkLayerDoc(read.value, { scope, stamp: stampOf(scope, identity), path, registry });
}

export function readLayers({ home, identity, atomic, registry }) {
  const scopes = ["global"];
  if (identity != null && identity.host !== "local") scopes.push("org");
  if (identity != null) scopes.push("repo");
  return scopes.map((scope) => readLayer({ home, scope, identity, atomic, registry })).filter((layer) => layer !== undefined);
}

export async function writeLayer({ home, scope, identity, atomic, layer }) {
  await atomic.writeKind(LAYER_KIND, layerPath(home, scope, identity), layer);
}

function rowFor(registry, scope, key) {
  const row = rowsOf(registry).get(key);
  if (row === undefined) throw usageError(`the key ${key} is not in the registry`);
  if (!row.layers.includes(scope)) throw usageError(`the key ${key} may live only on ${row.layers.join(", ")}, not on ${scope}`);
  return row;
}

export async function setKey({ home, scope, identity, atomic, registry, key, value }) {
  const row = rowFor(registry, scope, key);
  const problems = schemaOf(row.type)(value);
  if (problems.length > 0) throw usageError(describeProblems(row, key, problems));
  const existing = readLayer({ home, scope, identity, atomic, registry }) ?? emptyLayer(scope, identity);
  const layer = key === "active" ? { ...existing, active: value } : { ...existing, set: { ...existing.set, [key]: value } };
  await writeLayer({ home, scope, identity, atomic, layer });
  return { key, scope, value };
}

export async function unsetKey({ home, scope, identity, atomic, registry, key, entry }) {
  rowFor(registry, scope, key);
  if (key === "active") throw usageError("active cannot be inherited: set it to true or false");
  const existing = readLayer({ home, scope, identity, atomic, registry });
  if (existing === undefined || !Object.hasOwn(existing.set, key)) return { changed: false };
  const next = { ...existing.set };
  if (entry === undefined) delete next[key];
  else if (isObject(next[key]) && Object.hasOwn(next[key], entry)) next[key] = Object.fromEntries(Object.entries(next[key]).filter(([name]) => name !== entry));
  else return { changed: false };
  await writeLayer({ home, scope, identity, atomic, layer: { ...existing, set: next } });
  return { changed: true };
}
