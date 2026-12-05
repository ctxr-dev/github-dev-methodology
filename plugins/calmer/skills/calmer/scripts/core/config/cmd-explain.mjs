import { EXIT } from "../output.mjs";
import { rowsOf } from "../registry/rows.mjs";
import { resolve } from "../registry/resolve.mjs";
import { usageResult } from "./failure.mjs";
import { readLayers, usageError } from "./layers.mjs";

function factsFor(layers, rows, env) {
  const profileId = resolve(layers, rows, undefined, "profile").value;
  const profile = env.profiles.get(profileId);
  if (profile === undefined) throw usageError(`the profile ${profileId} is not a built-in or custom profile`);
  return { profile, capabilities: [...profile.uses], clients: [] };
}

function line(entry) {
  const base = `${entry.key} = ${JSON.stringify(entry.value)} (source: ${entry.source})`;
  return entry.inert ? `${base}; inert: ${entry.reason}` : base;
}

export async function runExplain(args, env) {
  if (args.length > 1) return usageResult("usage: calmer config explain [<key>]");
  const rows = rowsOf(env.registry);
  const layers = readLayers(env);
  const facts = factsFor(layers, rows, env);
  const ignored = layers.filter((layer) => layer.ignored.length > 0).map((layer) => ({ scope: layer.scope, keys: layer.ignored }));
  const notes = ignored.map(({ scope, keys }) => `${scope} layer holds the unknown ${keys.length === 1 ? "key" : "keys"} ${keys.join(", ")}, which ${keys.length === 1 ? "is" : "are"} ignored`);
  const [key] = args;
  if (key !== undefined) {
    if (!rows.has(key)) throw usageError(`the key ${key} is not in the registry`);
    const entry = { key, ...resolve(layers, rows, facts, key) };
    return { exit: EXIT.ok, lines: [line(entry), ...notes], data: ignored.length > 0 ? { ...entry, ignored } : entry };
  }
  const values = [...rows.keys()].sort().map((id) => ({ key: id, ...resolve(layers, rows, facts, id), ...(rows.get(id).profile_derived ? { profile_derived: true } : {}) }));
  return { exit: EXIT.ok, lines: [...values.map(line), ...notes], data: ignored.length > 0 ? { values, ignored } : { values } };
}
