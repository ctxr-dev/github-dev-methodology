import { expandedWords } from "./brace-lists.mjs";
import { programName } from "./words.mjs";
import { globQualifier } from "./glob-qualifier.mjs";

const BOUNDARIES = new Set(["|", "|&", "&&", "||", ";", ";;", "&", "\n", "(", ")"]);
const REDIRECTS = new Set(["<", ">", ">>", "<<", "<<-", "<<<", "<&", ">&", "&>", "&>>", ">|", ">!", ">>!", "<>"]);
const PREFIX_WORDS = new Set(["!", "{", "if", "then", "elif", "else", "while", "until", "do"]);
const LITERAL_COMMANDS = new Set(["[", "[[", "]]", "}", "{", "!"]);
const ASSIGNMENT = /^([A-Za-z_][A-Za-z0-9_]*)(\+?)=/;
const EXPORTERS = new Set(["export", "declare", "typeset"]);

const isPlain = (word) => word.type === "word" && word.bareOnly && !word.flags.backslash;
const textOf = (word) => (isPlain(word) ? word.value : null);

export function assignmentOf(word, origin) {
  const match = word.type === "word" ? ASSIGNMENT.exec(word.raw) : null;
  if (match === null) return null;
  return { name: match[1], value: word.value.slice(match[0].length), append: match[2] === "+", word, origin, raw: word.raw };
}

function programOf(word) {
  if (isPlain(word) && LITERAL_COMMANDS.has(word.value)) return { word, name: word.value, dynamic: false };
  return programName(word);
}

function exportsVariables(words) {
  const name = textOf(words[0]);
  if (!EXPORTERS.has(name)) return false;
  if (name === "export") return true;
  return words.slice(1).some((word) => /^-[A-Za-z]*x/.test(textOf(word) ?? ""));
}

function splitGroups(tokens) {
  const groups = [];
  let current = { tokens: [], before: null, indexes: [], evaluates: false };
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const qualifier = globQualifier(tokens, index);
    if (qualifier?.evaluates) current.evaluates = true;
    if (qualifier?.skip) {
      index = qualifier.close;
    } else if (token.type === "op" && BOUNDARIES.has(token.op)) {
      groups.push({ ...current, after: token.op });
      current = { tokens: [], before: token.op, indexes: [], evaluates: false };
    } else {
      current.tokens.push(token);
      current.indexes.push(index);
    }
  }
  groups.push({ ...current, after: null });
  return groups.filter((group) => group.tokens.length > 0);
}

function sortRedirects(group, heredocs) {
  const redirects = [];
  const words = [];
  for (let i = 0; i < group.tokens.length; i += 1) {
    const token = group.tokens[i];
    if (token.type === "op" && REDIRECTS.has(token.op)) {
      const next = group.tokens[i + 1];
      const target = next?.type === "word" ? next : null;
      const heredoc = heredocs.find((doc) => doc.tokenIndex === group.indexes[i]) ?? null;
      redirects.push({ op: token.op, fd: token.fd ?? null, target, heredoc, start: token.start, end: target?.end ?? token.end });
      if (target !== null) i += 1;
    } else if (token.type === "word") words.push(token);
  }
  return { redirects, words };
}

function leading(words) {
  const prefix = [];
  const vars = [];
  let i = 0;
  while (i < words.length && PREFIX_WORDS.has(textOf(words[i]))) {
    prefix.push(words[i].value);
    i += 1;
  }
  while (i < words.length && assignmentOf(words[i], "leading") !== null) {
    vars.push(assignmentOf(words[i], "leading"));
    i += 1;
  }
  while (i < words.length && textOf(words[i]) === "-") {
    prefix.push(words[i].value);
    i += 1;
  }
  return { prefix, vars, rest: words.slice(i) };
}

function exported(rest, vars) {
  if (rest.length === 0 || !exportsVariables(rest)) return { words: rest, exports: null };
  const kept = [];
  for (const word of rest) {
    const assignment = assignmentOf(word, "export");
    if (assignment === null) kept.push(word);
    else vars.push(assignment);
  }
  return { words: kept, exports: textOf(rest[0]) };
}

function build(group, index, heredocs) {
  const { redirects, words } = sortRedirects(group, heredocs);
  const split = leading(words);
  const expanded = split.rest.flatMap((word) => expandedWords(word));
  const unchanged = expanded.length === split.rest.length && expanded.every((word, at) => word === split.rest[at]);
  const first = group.tokens[0];
  const last = group.tokens[group.tokens.length - 1];
  const variant = (rest) => {
    const vars = [...split.vars];
    const outcome = exported(rest, vars);
    return {
      index,
      start: first.start,
      end: last.end,
      before: group.before,
      after: group.after,
      evaluates: group.evaluates,
      prefix: split.prefix,
      vars,
      words: outcome.words,
      exports: outcome.exports,
      redirects,
      program: outcome.words.length === 0 ? null : programOf(outcome.words[0]),
    };
  };
  return unchanged ? [variant(split.rest)] : [variant(split.rest), variant(expanded)];
}

export function segmentsOf(lexed) {
  return splitGroups(lexed.tokens).flatMap((group, index) => build(group, index, lexed.heredocs));
}

export function wordsOf(segment) {
  const targets = segment.redirects.map((redirect) => redirect.target).filter((word) => word !== null);
  const all = [...segment.vars.map((variable) => variable.word), ...segment.words, ...targets];
  return all.sort((a, b) => a.start - b.start);
}
