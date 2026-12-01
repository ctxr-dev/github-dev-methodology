import { join } from "node:path";
import { codeLines } from "./code-lines.mjs";

const WORD = /^[a-z][a-z0-9-]*$/;
const MAX_WORDS = 3;
const COMMAND = /(?:^|[\s/])calmer(?:\.mjs)?(?=\s)((?:\s+\S+)*)/g;
const PATH = /^[\w.-]+(?:\/[\w.-]+)+\.(?:md|mjs|json)$/;

function wordsAfter(tail) {
  const words = [];
  for (const token of tail.trim().split(/\s+/)) {
    if (words.length === MAX_WORDS || !WORD.test(token)) break;
    words.push(token);
  }
  return words;
}

export function citedCommands(text) {
  const found = [];
  for (const line of codeLines(text)) {
    for (const match of line.matchAll(COMMAND)) {
      const words = wordsAfter(match[1]);
      if (words.length > 0) found.push({ words, text: words.join(" ") });
    }
  }
  return found;
}

const startsWith = (long, short) => short.every((word, index) => long[index] === word);

export function commandProblems(text, forms) {
  const known = forms.map((form) => form.split(" ").filter((word) => WORD.test(word)));
  const dead = citedCommands(text).filter(({ words }) => !known.some((form) => startsWith(form, words) || startsWith(words, form)));
  return [...new Set(dead.map((entry) => entry.text))].map((name) => `cites calmer ${name}, which is not a command`);
}

export function citedPaths(text) {
  const paths = codeLines(text).flatMap((line) => line.split(/\s+/)).filter((token) => PATH.test(token));
  return [...new Set(paths)];
}

export function pathProblems(text, { bases, exists }) {
  return citedPaths(text)
    .filter((path) => !bases.some((base) => exists(join(base, path))))
    .map((path) => `cites ${path}, which does not exist`);
}
