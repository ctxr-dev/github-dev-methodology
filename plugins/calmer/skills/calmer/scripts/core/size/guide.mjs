import { SPLITTING_GUIDE } from "./limits.mjs";

const SIZE_WORDS = /\b(\d+\s*(?:lines?|loc|files?)|small|smaller|split|slice|stack(?:ed)?|big|large|size)\b/i;
const PULL_REQUEST = /\b(pull[- ]requests?|PRs?)\b/i;

export function guideLines(guide) {
  if (guide === "off") return Object.freeze([]);
  return Object.freeze(["Pull requests: a size warning points to a default way to split a big change; your own rules come first.", `Read ${SPLITTING_GUIDE} only when a size warning asks for it.`]);
}

export function sizeRuleLines(documents) {
  const found = [];
  for (const { path, text } of documents) {
    String(text).split("\n").forEach((line, at) => {
      if (PULL_REQUEST.test(line) && SIZE_WORDS.test(line)) found.push(`${path}:${at + 1}: ${line.trim()}`);
    });
  }
  return Object.freeze(found);
}
