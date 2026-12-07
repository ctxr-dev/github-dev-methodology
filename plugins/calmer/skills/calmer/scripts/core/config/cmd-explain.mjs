import { EXIT } from "../output.mjs";
import { rowsOf } from "../registry/rows.mjs";
import { resolve } from "../registry/resolve.mjs";
import { usageResult } from "./failure.mjs";
import { readLayers, usageError } from "./layers.mjs";
import { enforcedWithoutSetup, reachedWithoutSetup, repoIsSetUp } from "./explain-setup.mjs";

function factsFor(layers, rows, env) {
  const profileId = resolve(layers, rows, undefined, "profile").value;
  const profile = env.profiles.get(profileId);
  if (profile === undefined) throw usageError(`the profile ${profileId} is not a built-in or custom profile`);
  return { profile, capabilities: [...profile.uses], clients: [] };
}

function line(entry) {
  if (entry.source === "none") return `${entry.key}: no lock, because this repository is not set up and only an entry in your global layer reaches it`;
  const base = `${entry.key} = ${JSON.stringify(entry.value)} (source: ${entry.source})`;
  if (entry.notSetUp) return `${base}; this repository is not set up, so only your global layer counts and scoped reads as ask`;
  return entry.inert ? `${base}; inert: ${entry.reason}` : base;
}

function explained({ layers, rows, facts, setUp }, key) {
  if (setUp || !reachedWithoutSetup(key)) return { key, ...resolve(layers, rows, facts, key) };
  return { key, ...enforcedWithoutSetup(layers, rows, key), notSetUp: true };
}

export async function runExplain(args, env) {
  if (args.length > 1) return usageResult("usage: calmer config explain [<key>]");
  const rows = rowsOf(env.registry);
  const layers = readLayers(env);
  const facts = factsFor(layers, rows, env);
  const ignored = layers.filter((layer) => layer.ignored.length > 0).map((layer) => ({ scope: layer.scope, keys: layer.ignored }));
  const notes = ignored.map(({ scope, keys }) => `${scope} layer holds the unknown ${keys.length === 1 ? "key" : "keys"} ${keys.join(", ")}, which ${keys.length === 1 ? "is" : "are"} ignored`);
  const context = { layers, rows, facts, setUp: repoIsSetUp(layers) };
  const [key] = args;
  if (key !== undefined) {
    if (!rows.has(key)) throw usageError(`the key ${key} is not in the registry`);
    const entry = explained(context, key);
    return { exit: EXIT.ok, lines: [line(entry), ...notes], data: ignored.length > 0 ? { ...entry, ignored } : entry };
  }
  const values = [...rows.keys()].sort().map((id) => ({ ...explained(context, id), ...(rows.get(id).profile_derived ? { profile_derived: true } : {}) }));
  return { exit: EXIT.ok, lines: [...values.map(line), ...notes], data: ignored.length > 0 ? { values, ignored } : { values } };
}
