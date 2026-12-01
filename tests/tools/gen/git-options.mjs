import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const PINNED_GIT = "2.56.1";
export const PINNED_GH = "2.104.0";
export const OPTIONS_PATH = "plugins/calmer/skills/calmer/assets/guard/git-options.json";
export const GH_OPTIONS_PATH = "plugins/calmer/skills/calmer/assets/guard/gh-options.json";
export const outputs = [OPTIONS_PATH, GH_OPTIONS_PATH];
export const TABLE_VERSION = 1;

export const VERBS = Object.freeze([
  "am", "branch", "checkout", "cherry-pick", "clean", "commit", "commit-tree", "fetch", "merge", "pull", "push",
  "rebase", "reset", "revert", "switch", "symbolic-ref", "tag", "update-ref",
]);

const ALIASES = Object.freeze({ branch: { with: "contains", without: "no-contains" }, tag: { with: "contains", without: "no-contains" } });
const OPTION_LINE = /^ {4}(-\S.*?)(?: {2,}\S.*)?$/;
const KIND_RANK = { none: 0, required: 1, optional: 2 };

function hintKind(rest) {
  if (rest === "") return "none";
  if (rest.startsWith("[=") || /^\[<[^>]*>\]$/.test(rest)) return "optional";
  return /^(?:=|\s+[<(\[])/.test(rest) ? "required" : "none";
}

function parseAlternative(text) {
  const long = /^--(?<negatable>\[no-\])?(?<name>[A-Za-z0-9][A-Za-z0-9-]*)(?<rest>.*)$/.exec(text);
  if (long !== null) return { long: long.groups.name, negatable: long.groups.negatable !== undefined, kind: hintKind(long.groups.rest) };
  const short = /^-(?<letter>[A-Za-z0-9])(?<rest>.*)$/.exec(text);
  return short === null ? null : { short: short.groups.letter, kind: hintKind(short.groups.rest) };
}

export function parseUsage(text) {
  const found = [];
  for (const line of text.split("\n")) {
    const spec = OPTION_LINE.exec(line)?.[1];
    if (spec === undefined) continue;
    const parts = spec.split(/,\s+(?=-)/).map(parseAlternative).filter((part) => part !== null);
    const long = parts.find((part) => part.long !== undefined);
    const short = parts.find((part) => part.short !== undefined);
    const kind = parts.map((part) => part.kind).sort((a, b) => KIND_RANK[b] - KIND_RANK[a])[0];
    if (long === undefined && short === undefined) continue;
    found.push({ long: long?.long ?? null, short: short?.short ?? null, value: kind, negatable: long?.negatable ?? false });
  }
  return found;
}

export function parseHelper(text) {
  const tokens = text.split(/\s+/).filter((token) => token.startsWith("--"));
  const split = tokens.indexOf("--");
  const positives = split < 0 ? tokens : tokens.slice(0, split);
  const negations = new Set((split < 0 ? [] : tokens.slice(split + 1)).map((token) => token.slice(2)));
  return positives.map((token) => {
    const required = token.endsWith("=");
    const long = token.slice(2, required ? -1 : undefined);
    return { long, required, negatable: negations.has(`no-${long}`) };
  });
}

const orderKey = (option) => String(option.long ?? `~${option.short}`);

export function mergeVerb(usage, helper, aliases = {}) {
  const byLong = new Map(usage.filter((option) => option.long !== null).map((option) => [option.long, option]));
  const listed = new Set(helper.map((option) => option.long));
  const fromHelper = helper.map(({ long, required, negatable }) => {
    const own = byLong.get(long);
    const seen = own ?? byLong.get(aliases[long]);
    return { long, short: own?.short ?? null, value: seen?.value ?? (required ? "required" : "none"), negatable };
  });
  const rest = usage.filter((option) => option.long === null || !listed.has(option.long));
  return [...fromHelper, ...rest].sort((a, b) => (orderKey(a) < orderKey(b) ? -1 : orderKey(a) > orderKey(b) ? 1 : 0));
}

export function deriveTable(run, version) {
  const verbs = {};
  for (const verb of VERBS) {
    verbs[verb] = { options: mergeVerb(parseUsage(run([verb, "-h"])), parseHelper(run([verb, "--git-completion-helper-all"])), ALIASES[verb]) };
  }
  const names = String(run(["--list-cmds=builtins"])).split("\n").map((name) => name.trim());
  const builtins = [...new Set(names.filter((name) => /^[a-z][a-z0-9-]*$/.test(name)))].sort();
  return { v: TABLE_VERSION, git: version, builtins, verbs };
}

export function renderTable(table) {
  const verbs = Object.entries(table.verbs).map(([verb, entry]) => {
    const rows = entry.options.map((option) => `      ${JSON.stringify(option)}`).join(",\n");
    return `    ${JSON.stringify(verb)}: {\n      "options": [\n${rows}\n      ]\n    }`;
  });
  const builtins = table.builtins.map((name) => `    ${JSON.stringify(name)}`).join(",\n");
  return `{\n  "v": ${table.v},\n  "git": ${JSON.stringify(table.git)},\n  "builtins": [\n${builtins}\n  ],\n  "verbs": {\n${verbs.join(",\n")}\n  }\n}\n`;
}

function gitRunner(cwd) {
  const env = { PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", LC_ALL: "C" };
  return (args) => {
    try {
      return execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      return `${error.stdout ?? ""}${error.stderr ?? ""}`;
    }
  };
}

export function installedVersion() {
  try {
    const text = execFileSync("git", ["--version"], { encoding: "utf8" }).trim();
    return /^git version (\d+\.\d+\.\d+)/.exec(text)?.[1] ?? null;
  } catch {
    return null;
  }
}

const GH_HEADING = /^#{2,4} gh (.+)$/;
const GH_FLAG = /^ {2}(?:-(?<short>[A-Za-z0-9]), | {4})--(?<long>[A-Za-z0-9][A-Za-z0-9-]*)(?<optional>\[=[^\]]*\])?(?<tail>.*)$/;

function headingPath(text) {
  const words = text.split(" ");
  const stop = words.findIndex((word) => /^[<[{-]/.test(word));
  return (stop < 0 ? words : words.slice(0, stop)).join(" ");
}

function ghKind({ optional, tail }) {
  if (optional !== undefined) return "optional";
  return /^ \S/.test(tail) ? "required" : "none";
}

export function parseGhReference(text) {
  const entries = new Map();
  let current = null;
  let expectAliases = false;
  for (const line of text.split("\n")) {
    const heading = GH_HEADING.exec(line);
    const flag = GH_FLAG.exec(line);
    if (heading !== null) {
      current = headingPath(heading[1]);
      if (!entries.has(current)) entries.set(current, { aliases: [], own: [] });
      expectAliases = false;
    } else if (current === null) {
      continue;
    } else if (line === "Aliases") {
      expectAliases = true;
    } else if (flag !== null) {
      entries.get(current).own.push({ long: flag.groups.long, short: flag.groups.short ?? null, value: ghKind(flag.groups), negatable: false });
      expectAliases = false;
    } else if (expectAliases && line.startsWith("gh ")) {
      for (const alias of line.split(", ")) entries.get(current).aliases.push(alias.replace(/^gh /, ""));
      expectAliases = false;
    }
  }
  return entries;
}

function inheritedOptions(entries, path) {
  const words = path.split(" ");
  const chain = words.map((_, index) => words.slice(0, index + 1).join(" ")).filter((name) => entries.has(name));
  const byLong = new Map();
  for (const name of chain) for (const option of entries.get(name).own) byLong.set(option.long, option);
  return [...byLong.values()].sort((a, b) => (orderKey(a) < orderKey(b) ? -1 : orderKey(a) > orderKey(b) ? 1 : 0));
}

export function deriveGhTable(text, version) {
  const entries = parseGhReference(text);
  const commands = {};
  for (const path of [...entries.keys()].sort()) {
    commands[path] = { aliases: [...new Set(entries.get(path).aliases)].sort(), options: inheritedOptions(entries, path) };
  }
  return { v: TABLE_VERSION, gh: version, commands };
}

export function renderGhTable(table) {
  const rows = Object.entries(table.commands).map(([path, entry]) => {
    const options = entry.options.map((option) => `        ${JSON.stringify(option)}`).join(",\n");
    const body = entry.options.length === 0 ? "[]" : `[\n${options}\n      ]`;
    return `    ${JSON.stringify(path)}: {\n      "aliases": ${JSON.stringify(entry.aliases)},\n      "options": ${body}\n    }`;
  });
  return `{\n  "v": ${table.v},\n  "gh": ${JSON.stringify(table.gh)},\n  "commands": {\n${rows.join(",\n")}\n  }\n}\n`;
}

function ghRun(args, cwd) {
  const env = { PATH: process.env.PATH, HOME: cwd, GH_CONFIG_DIR: cwd, NO_COLOR: "1", GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1", LC_ALL: "C" };
  return execFileSync("gh", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

export function installedGhVersion() {
  try {
    return /^gh version (\d+\.\d+\.\d+)/.exec(ghRun(["--version"], tmpdir()).trim())?.[1] ?? null;
  } catch {
    return null;
  }
}

function committedOr(root, path, tool, pinned, installed) {
  const committed = join(root, path);
  if (!existsSync(committed)) throw new Error(`the ${tool} option table can be generated only with ${tool} ${pinned}; this machine has ${installed}`);
  return readFileSync(committed, "utf8");
}

function gitTable(root) {
  if (installedVersion() !== PINNED_GIT) return committedOr(root, OPTIONS_PATH, "git", PINNED_GIT, installedVersion());
  const dir = mkdtempSync(join(tmpdir(), "git-options-"));
  try {
    const run = gitRunner(dir);
    run(["init", "-q", "."]);
    return renderTable(deriveTable(run, PINNED_GIT));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function ghTable(root) {
  if (installedGhVersion() !== PINNED_GH) return committedOr(root, GH_OPTIONS_PATH, "gh", PINNED_GH, installedGhVersion());
  const dir = mkdtempSync(join(tmpdir(), "gh-options-"));
  try {
    return renderGhTable(deriveGhTable(ghRun(["reference"], dir), PINNED_GH));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function generate(root) {
  return new Map([[OPTIONS_PATH, gitTable(root)], [GH_OPTIONS_PATH, ghTable(root)]]);
}
