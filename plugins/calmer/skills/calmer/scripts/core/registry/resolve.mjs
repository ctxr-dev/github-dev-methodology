import { rowsOf } from "./rows.mjs";

export const STRUCTURAL_KEYS = Object.freeze(["profile", "tracker.kind", "provider.github.hosts", "active"]);
const RANK = Object.freeze({ global: 0, org: 1, repo: 2 });
const isPlain = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

export class ResolveError extends Error {
  constructor(message) {
    super(`calmer: ${message}`);
    this.name = "ResolveError";
  }
}

export const layerKind = (layer) => String(layer.scope).split(":")[0];

export function mergeValue(base, next) {
  if (!isPlain(base) || !isPlain(next)) return structuredClone(next);
  const merged = structuredClone(base);
  for (const [entry, value] of Object.entries(next)) {
    if (value === null) delete merged[entry];
    else if (isPlain(value) && isPlain(merged[entry])) merged[entry] = mergeValue(merged[entry], value);
    else merged[entry] = isPlain(value) ? mergeValue({}, value) : structuredClone(value);
  }
  return merged;
}

function ranked(layers) {
  for (const layer of layers) if (RANK[layerKind(layer)] === undefined) throw new ResolveError(`"${layer.scope}" is not a layer scope`);
  return [...layers].sort((left, right) => RANK[layerKind(left)] - RANK[layerKind(right)]);
}

function entryOf(layer, row) {
  if (row.id === "active") return typeof layer.active === "boolean" ? { value: layer.active } : undefined;
  return Object.hasOwn(layer.set ?? {}, row.id) ? { value: layer.set[row.id] } : undefined;
}

export function layered(layers, row, { profileDefault = {} } = {}) {
  let value = structuredClone(row.default);
  let source = "default";
  if (Object.hasOwn(profileDefault, "value")) {
    value = mergeValue(value, profileDefault.value);
    source = "profile";
  }
  for (const layer of ranked(layers)) {
    const kind = layerKind(layer);
    const entry = row.layers.includes(kind) ? entryOf(layer, row) : undefined;
    if (entry === undefined) continue;
    value = mergeValue(value, entry.value);
    source = kind;
  }
  return { value, source };
}

function globalOnly(layers, rows, key) {
  const row = rows.get(key);
  const layer = ranked(layers).filter((candidate) => layerKind(candidate) === "global").at(-1);
  if (layer === undefined || !Object.hasOwn(layer.set ?? {}, key)) return { source: "none" };
  if (row !== undefined && !row.layers.includes("global")) return { source: "none" };
  return { value: structuredClone(layer.set[key]), source: "global" };
}

function reasonFor(profile, row, missing) {
  const reasons = profile.inertReasons ?? {};
  return reasons[row.category] ?? reasons.default ?? `needs ${missing.join(", ")}`;
}

function gated(row, effective, facts) {
  const capabilities = new Set(facts.capabilities ?? []);
  const missing = row.requires.filter((name) => !capabilities.has(name));
  if (missing.length === 0) return effective;
  const result = { value: structuredClone(row.default), source: "default", inert: true, reason: reasonFor(facts.profile, row, missing) };
  if (effective.source !== "default" && effective.source !== "profile") result.ignored = { value: effective.value, source: effective.source };
  return result;
}

export function resolve(layers, registry, facts, key) {
  const rows = rowsOf(registry);
  if (facts?.mode === "global-only") return globalOnly(layers, rows, key);
  const row = rows.get(key);
  if (row === undefined) throw new ResolveError(`the key ${key} is not in the registry`);
  if (facts === undefined) {
    if (!STRUCTURAL_KEYS.includes(key)) throw new ResolveError(`${key} is not a structural key, so phase 1 does not resolve it`);
    return layered(layers, row);
  }
  const flags = facts.profile?.flags ?? {};
  const profileDefault = row.profile_derived && Object.hasOwn(flags, key) ? { value: flags[key] } : {};
  return gated(row, layered(layers, row, { profileDefault }), facts);
}

export function resolveGlobalOnly(globalLayer, registry, key) {
  return resolve(globalLayer === undefined ? [] : [globalLayer], registry, { mode: "global-only" }, key);
}
