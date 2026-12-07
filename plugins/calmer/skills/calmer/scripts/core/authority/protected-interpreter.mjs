import { join } from "node:path";
import { SHELL_TEXT_VIA } from "./interpreters.mjs";
import { askHit, denyHit } from "./protected-reasons.mjs";
import { isExactMatch } from "./protected-segment.mjs";

const QUOTED = /(["'`])((?:\\.|(?!\1)[^\\])*)\1/gs;
const EDGE = /^[\s()[\]{}<>;,'"`]+|[\s()[\]{}<>;,'"`]+$/g;
const INTERPOLATION_END = "}/";

export const carriesText = (unit) => unit.kind === "interpreter-text" || unit.kind === "script-text" || SHELL_TEXT_VIA.test(unit.via);

function afterInterpolations(candidate) {
  const tails = [];
  for (let at = candidate.indexOf(INTERPOLATION_END); at >= 0; at = candidate.indexOf(INTERPOLATION_END, at + 1)) tails.push(candidate.slice(at + 1));
  return tails;
}

export function textCandidates(text) {
  const found = new Set();
  for (const match of text.matchAll(QUOTED)) if (match[2] !== "") found.add(match[2]);
  for (const piece of text.split(/\s+/)) {
    const word = piece.replace(EDGE, "");
    if (word.includes("/")) found.add(word);
  }
  for (const candidate of [...found]) for (const tail of afterInterpolations(candidate)) found.add(tail);
  return [...found];
}

const startsFromAccount = (candidate) => !candidate.startsWith("~") && !candidate.startsWith("$");

function sourcesOf(candidate, kit) {
  const own = { raw: candidate, plain: true };
  return startsFromAccount(candidate) ? [own, { raw: join(kit.facts.account, candidate), plain: true }] : [own];
}

export function interpreterHits(unit, kit) {
  const ids = [];
  const exact = [];
  for (const candidate of textCandidates(unit.text)) {
    for (const source of sourcesOf(candidate, kit)) {
      for (const target of kit.resolve(source)) {
        for (const match of kit.judge(target)) {
          if (match.how === "ancestor") continue;
          ids.push(match.id);
          if (isExactMatch(match)) exact.push(match.id);
        }
      }
    }
  }
  if (ids.length === 0) return [];
  const denied = unit.kind === "interpreter-text" && exact.length > 0 ? [denyHit("sentinel-home-write", unit.id, exact)] : [];
  return [...denied, askHit("protected-interpreter", unit.id, ids)];
}
