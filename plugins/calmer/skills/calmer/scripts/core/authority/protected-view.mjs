import { assignmentOf } from "./segments.mjs";
import { programName } from "./words.mjs";
import { unwrapWords } from "./wrappers.mjs";

export const PLAIN_WRAPPERS = new Set(["env", "command", "builtin", "exec", "time", "timeout", "nohup", "nice", "sudo", "xargs", "launchctl"]);
const OUTPUT_OPS = new Set([">", ">>", ">|", "&>", "&>>", "<>", ">&"]);
const BANG_OPS = new Set([">", ">>"]);
const SKIPPED_OPS = new Set(["<<", "<<-", "<<<", "<&"]);
const DESCRIPTOR_COPY = /^(\d+|-)$/;
const MAX_WRAPPERS = 8;

export const isPlainWrapperUnit = (unit) => unit.wrapper !== null && PLAIN_WRAPPERS.has(unit.wrapper.name) && unit.via === unit.wrapper.name;

const nameOf = (word) => {
  const found = programName(word);
  return found.dynamic ? null : found.name;
};

export const isBare = (word) => !word.raw.includes("/") && !word.raw.startsWith("~");

function leadingAssignments(words) {
  const vars = [];
  let i = 0;
  while (i < words.length && assignmentOf(words[i], "leading") !== null) {
    vars.push(assignmentOf(words[i], "leading"));
    i += 1;
  }
  return { vars, rest: words.slice(i) };
}

export function effectiveSegment(segment) {
  let words = segment.words;
  const vars = [...segment.vars];
  const dirs = [];
  const programs = words.length > 0 ? [words[0]] : [];
  for (let depth = 0; depth < MAX_WRAPPERS && words.length > 0; depth += 1) {
    const name = nameOf(words[0]);
    if (name === "eval" && words.length > 1) words = words.slice(1);
    else if (name !== null && PLAIN_WRAPPERS.has(name)) {
      const out = unwrapWords(name, words);
      if (out.split !== null || out.inner.length === 0) break;
      dirs.push(...out.dirs);
      const peeled = leadingAssignments(out.inner);
      vars.push(...peeled.vars);
      words = peeled.rest;
    } else break;
    if (words.length > 0) programs.push(words[0]);
  }
  return { words, vars, dirs, programs, program: words[0] ?? null, name: words.length > 0 ? nameOf(words[0]) : null };
}

function dataWords(segment) {
  const found = new Set();
  for (const command of segment.commands) {
    if (command.speculative === true) continue;
    for (const option of command.options) if (option.data) found.add(option.valueWord ?? option.word);
  }
  return found;
}

function bangTargets(segment, target) {
  if (target.raw === "!") {
    const next = segment.words.find((word) => word.start >= target.end);
    return next === undefined ? [target] : [next];
  }
  if (!target.raw.startsWith("!")) return [target];
  return [{ raw: target.raw.slice(1), value: target.value.slice(1), start: target.start, end: target.end }];
}

function redirectWords(segment) {
  const outputs = [];
  const inputs = [];
  for (const redirect of segment.redirects) {
    const target = redirect.target;
    if (target === null || redirect.heredoc !== null || SKIPPED_OPS.has(redirect.op)) continue;
    if (!OUTPUT_OPS.has(redirect.op)) inputs.push(target);
    else if (redirect.op === ">&" && DESCRIPTOR_COPY.test(target.value)) continue;
    else outputs.push(...(BANG_OPS.has(redirect.op) ? bangTargets(segment, target) : [target]));
  }
  return { outputs, inputs };
}

export function buildView(segment, kit, exempt = null) {
  const eff = effectiveSegment(segment);
  const data = dataWords(segment);
  const redirects = redirectWords(segment);
  const skipped = new Set(eff.programs.filter(isBare));
  const entries = new Map();
  const consider = (word) => {
    if (word === exempt || data.has(word) || skipped.has(word) || entries.has(word)) return;
    entries.set(word, kit.resolve(word).map((target) => ({ target, matches: kit.judge(target) })));
  };
  for (const variable of eff.vars) consider(variable.word);
  for (const word of segment.words) consider(word);
  for (const word of [...redirects.outputs, ...redirects.inputs]) consider(word);
  return { segment, eff, entries, redirects };
}

export const hasVerb = (view) => view.eff.program !== null;

export function isReader(view, readers) {
  const word = view.eff.program;
  return word !== null && isBare(word) && !word.expands && readers.has(word.value);
}

export function matchedEntries(view) {
  return [...view.entries.entries()].flatMap(([word, list]) => list.filter((entry) => entry.matches.length > 0).map((entry) => ({ word, ...entry })));
}
