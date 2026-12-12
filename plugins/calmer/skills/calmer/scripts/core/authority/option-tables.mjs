import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const GUARD_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "assets", "guard");
export const GIT_TABLE_FILE = join(GUARD_DIR, "git-options.json");
export const GH_TABLE_FILE = join(GUARD_DIR, "gh-options.json");
export const WGET_TABLE_FILE = join(GUARD_DIR, "wget-options.json");

const prefixes = (path) => path.split(" ").map((_, index, parts) => parts.slice(0, index + 1).join(" "));

export function compileCommand(options, aliases = []) {
  const names = [];
  const shorts = new Map();
  for (const option of options) {
    if (option.long !== null) {
      names.push({ name: option.long, option, negated: false });
      if (option.negatable === true) names.push({ name: `no-${option.long}`, option, negated: true });
    }
    if (option.short !== null && !shorts.has(option.short)) shorts.set(option.short, option);
  }
  const byName = new Map();
  for (const entry of names) if (!byName.has(entry.name)) byName.set(entry.name, entry);
  return { options, names, shorts, byName, aliases };
}

export function compileGit(json) {
  const verbs = new Map(Object.entries(json.verbs).map(([verb, entry]) => [verb, compileCommand(entry.options)]));
  return { tool: "git", version: json.git, verbs, builtins: new Set(json.builtins) };
}

export const compileWget = (json) => compileCommand(json.options);

export function compileGh(json) {
  const commands = new Map();
  const aliasPaths = new Map();
  for (const [path, entry] of Object.entries(json.commands)) {
    commands.set(path, compileCommand(entry.options, entry.aliases));
    for (const alias of entry.aliases) aliasPaths.set(alias, path);
  }
  const every = [...commands.keys(), ...aliasPaths.keys()];
  const known = new Set(every.flatMap(prefixes));
  known.add("help");
  const groups = new Set(every.flatMap((path) => prefixes(path).slice(0, -1)));
  return { tool: "gh", version: json.gh, commands, aliasPaths, known, groups };
}

let shipped = null;

export function loadTables({ gitFile = GIT_TABLE_FILE, ghFile = GH_TABLE_FILE, wgetFile = WGET_TABLE_FILE } = {}) {
  const load = (file) => JSON.parse(readFileSync(file, "utf8"));
  return { git: compileGit(load(gitFile)), gh: compileGh(load(ghFile)), wget: compileWget(load(wgetFile)) };
}

export function shippedTables() {
  shipped ??= loadTables();
  return shipped;
}
