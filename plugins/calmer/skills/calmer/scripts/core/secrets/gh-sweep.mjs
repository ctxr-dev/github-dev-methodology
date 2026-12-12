import { guard } from "../authority/guard-store.mjs";

const GLOB_CHARS = /[*?[]/;
const PATH_SHAPE = /[./]/;
const LONGEST_PATH = 4096;
const STDIN = "the operand standard input";

function candidatesOf(word) {
  const found = [];
  if (!word.startsWith("-")) found.push(word);
  const equals = word.indexOf("=");
  if (equals > 0) {
    const value = word.slice(equals + 1);
    found.push(value.startsWith("@") ? value.slice(1) : value);
    const at = value.indexOf("=");
    if (at > 0) found.push(value.slice(at + 1).replace(/^@/, ""));
  }
  if (/^-[A-Za-z]./.test(word) && !word.startsWith("--")) found.push(word.slice(2).replace(/^@/, ""));
  return found.filter((candidate) => candidate !== "" && candidate.length <= LONGEST_PATH);
}

function isFile(candidate, ctx) {
  try {
    return ctx.stat(candidate.startsWith("/") ? candidate : `${ctx.cwd}/${candidate}`).isFile();
  } catch {
    return false;
  }
}

export function isReadOnlyGh(sub, verb) {
  if (sub === undefined) return true;
  const path = verb === undefined ? sub : `${sub} ${verb}`;
  return guard().sendForms.ghReadOnly.some((entry) => path === entry || path.startsWith(`${entry} `));
}

export function sweepGhWords(words, ctx, out, { addValue, addFile }) {
  for (let at = 1; at < words.length; at += 1) {
    const word = words[at];
    if (word === "<") {
      out.unresolved.push("a redirect from standard input");
      at += 1;
      continue;
    }
    if (word === "--") continue;
    if (word === "-") {
      out.unresolved.push(STDIN);
      continue;
    }
    addValue(out, word, ctx);
    for (const candidate of new Set(candidatesOf(word))) {
      if (candidate === "-") out.unresolved.push(STDIN);
      else if (GLOB_CHARS.test(candidate) && PATH_SHAPE.test(candidate) && !/\s/.test(candidate)) out.unresolved.push("the operand a glob");
      else if (isFile(candidate, ctx)) addFile(out, candidate, ctx);
    }
  }
}
