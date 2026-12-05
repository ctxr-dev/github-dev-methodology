import { isAbsolute, resolve } from "node:path";
import { effectiveSegment } from "../../core/authority/protected-view.mjs";

const CHANGERS = new Set(["cd", "pushd", "popd"]);
const SHELL_PREFIXES = new Set(["builtin", "command"]);
const RUNS_IN_SHELL = new Set(["eval", "source", "."]);
const LITERAL_COMMANDS = new Set(["[", "[[", "]]", "{", "}", "!"]);
const STACK_INDEX = /^\+\d+$/;
const FROM_HERE = /^(\/|\.\.?(\/|$))/;
const PIPES = new Set(["|", "|&"]);
const CONTINUES = new Set(["&&", "||"]);
const RUNS_IN_MATCH_FOLDER = new Set(["-execdir", "-okdir"]);
const MAX_FOLDERS = 16;

export function whereOf({ cwd, env, account }) {
  const home = typeof env?.HOME === "string" && isAbsolute(env.HOME) ? env.HOME : account;
  return { cwd: resolve(cwd), home, cdpath: typeof env?.CDPATH === "string" && env.CDPATH !== "" };
}

function merge(a, b) {
  if (a === null || b === null) return null;
  const all = new Set([...a, ...b]);
  return all.size > MAX_FOLDERS ? null : all;
}

function homeFolder(text, home) {
  if (text !== "~" && !text.startsWith("~/")) return null;
  return typeof home === "string" && isAbsolute(home) ? resolve(home, text.slice(2)) : null;
}

function destination(folder, word, where, searchesPath) {
  if (word.unreadable || word.quotedVariable) return null;
  const text = word.value;
  if (text === "" || text === "-") return null;
  if (text.startsWith("~") && word.parts[0].kind === "bare") return word.bareOnly ? homeFolder(text, where.home) : null;
  if (isAbsolute(text)) return resolve(text);
  return searchesPath && where.cdpath && !FROM_HERE.test(text) ? null : resolve(folder, text);
}

function moveAll(folders, word, where, searchesPath) {
  if (folders === null) return null;
  const moved = new Set();
  for (const folder of folders) {
    const next = destination(folder, word, where, searchesPath);
    if (next === null) return null;
    moved.add(next);
  }
  return moved.size > MAX_FOLDERS ? null : moved;
}

export const withGitDirs = (folders, dirs, where) => dirs.reduce((current, word) => moveAll(current, word, where, false), folders);

function operandsOf(words) {
  const operands = [];
  let options = 0;
  let ended = false;
  for (const word of words.slice(1)) {
    if (!ended && word.value === "--") ended = true;
    else if (!ended && word.value.startsWith("-") && word.value.length > 1) options += 1;
    else operands.push(word);
  }
  return { operands, options };
}

function changedTo(eff, entry, where) {
  if (eff.name === "popd") return null;
  const { operands, options } = operandsOf(eff.words);
  if (operands.length !== 1) return null;
  if (eff.name === "pushd" && (options > 0 || STACK_INDEX.test(operands[0].value))) return null;
  return moveAll(entry, operands[0], where, true);
}

const inCurrentShell = (eff) => eff.dirs.length === 0 && eff.programs.slice(0, -1).every((word) => SHELL_PREFIXES.has(word.value));

function mayRunInShell(eff) {
  if (eff.program === null) return false;
  if (eff.name === null) return !LITERAL_COMMANDS.has(eff.program.value);
  return eff.programs.some((word) => RUNS_IN_SHELL.has(word.value));
}

function folderAfter(eff, entry, where) {
  if (!CHANGERS.has(eff.name)) return entry;
  return inCurrentShell(eff) ? changedTo(eff, entry, where) : null;
}

const startsInMatchFolders = (eff) => eff.name === "find" && eff.words.some((word) => RUNS_IN_MATCH_FOLDER.has(word.value));

function effectOf(segment, eff, entry, where) {
  if (mayRunInShell(eff)) return { ok: null, fail: null };
  const moved = folderAfter(eff, entry, where);
  return segment.prefix.includes("!") ? { ok: entry, fail: moved } : { ok: moved, fail: entry };
}

function inputOf(before, list, stack) {
  if (before === "&&") return list.ok;
  if (before === "||") return list.fail;
  const everywhere = merge(list.ok, list.fail);
  if (before === "(") stack.push(everywhere);
  return everywhere;
}

function afterwards({ before, after }, list, effect, input, stack) {
  if (after === ")" && stack.length > 0) {
    const restored = stack.pop();
    return { ok: restored, fail: restored };
  }
  const flat = PIPES.has(before) || PIPES.has(after) ? { ok: input, fail: input } : effect;
  if (before === "&&") return { ok: flat.ok, fail: merge(list.fail, flat.fail) };
  if (before === "||") return { ok: merge(list.ok, flat.ok), fail: flat.fail };
  return flat;
}

function walk(segments, entry, where, plan) {
  const stack = [];
  let list = { ok: entry, fail: entry };
  let chain = list;
  let reach = entry;
  for (const segment of segments) {
    if (!CONTINUES.has(segment.before)) chain = list;
    const eff = effectiveSegment(segment);
    const input = inputOf(segment.before, list, stack);
    const folders = eff.dirs.length > 0 ? null : input;
    plan.set(segment, folders);
    reach = merge(reach, startsInMatchFolders(eff) ? null : folders);
    list = afterwards(segment, list, effectOf(segment, eff, input, where), input, stack);
    if (segment.after === "&") list = chain;
  }
  return reach;
}

export function planFolders(units, where) {
  const plan = new Map();
  const reaches = new Map();
  for (const unit of units) {
    const entry = unit.parent === null ? new Set([where.cwd]) : reaches.get(unit.parent) ?? null;
    reaches.set(unit.id, unit.call === null ? entry : walk(unit.call.segments, entry, where, plan));
  }
  return plan;
}
