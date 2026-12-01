import { join } from "node:path";
import { askHit } from "./protected-reasons.mjs";

const QUOTED = /(["'`])((?:\\.|(?!\1)[^\\])*)\1/gs;
const EDGE = /^[\s()[\]{}<>;,'"`]+|[\s()[\]{}<>;,'"`]+$/g;
const SHELL_TEXT = /^(sh|bash|zsh) -c$/;

export const carriesText = (unit) => unit.kind === "interpreter-text" || unit.kind === "script-text" || SHELL_TEXT.test(unit.via);

export function textCandidates(text) {
  const found = new Set();
  for (const match of text.matchAll(QUOTED)) if (match[2] !== "") found.add(match[2]);
  for (const piece of text.split(/\s+/)) {
    const word = piece.replace(EDGE, "");
    if (word.includes("/")) found.add(word);
  }
  return [...found];
}

const startsFromAccount = (candidate) => !candidate.startsWith("~") && !candidate.startsWith("$");

function sourcesOf(candidate, kit) {
  const own = { raw: candidate, plain: true };
  return startsFromAccount(candidate) ? [own, { raw: join(kit.facts.account, candidate), plain: true }] : [own];
}

export function interpreterHits(unit, kit) {
  const ids = [];
  for (const candidate of textCandidates(unit.text)) {
    for (const source of sourcesOf(candidate, kit)) {
      for (const target of kit.resolve(source)) {
        for (const match of kit.judge(target)) if (match.how !== "ancestor") ids.push(match.id);
      }
    }
  }
  return ids.length === 0 ? [] : [askHit("protected-interpreter", unit.id, ids)];
}
