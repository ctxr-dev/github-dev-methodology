import { holdsSegment } from "./grouping.mjs";
import { guard } from "./guard-store.mjs";
import { gitPatterns } from "./patterns-git.mjs";

const WINDOW = 6;
const LEAD = "(?:^|[^A-Za-z0-9_./-])";
const TAIL = "(?:$|[^A-Za-z0-9_-])";
const GAP = `(?:\\s+[^\\s;&|]+){0,${WINDOW}}?\\s+`;
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const cache = new WeakMap();

export const pairRegex = (pair) => new RegExp(LEAD + pair.map(escaped).join(GAP) + TAIL);

function hostPairs(patterns) {
  return patterns.flatMap((row) => {
    if (row.form === "gh") return [["gh", ...row.path.split(" ")]];
    return row.form === "graphql" ? [[row.name]] : [];
  });
}

const isWord = (text) => typeof text === "string" && /^[A-Za-z][A-Za-z0-9-]*$/.test(text);

function sendPairs(form) {
  return form.pairs.flatMap(([program, verb]) => {
    if (verb !== null) return [[program, verb]];
    if (form.class !== "publish") return [[program]];
    const verbs = form.positives.filter((positive) => positive[0] === program && isWord(positive[1])).map((positive) => positive[1]);
    return verbs.length === 0 ? [[program]] : [...new Set(verbs)].map((word) => [program, word]);
  });
}

const dataPairs = () => [...gitPatterns().forms.flatMap((form) => form.pairs), ...guard().sendForms.forms.flatMap(sendPairs)];

export function segmentTest(patterns) {
  if (!cache.has(patterns)) {
    const pairs = [...dataPairs(), ...hostPairs(patterns), ["gh", "api"]];
    cache.set(patterns, { rows: pairs.filter((pair) => pair.length > 1).map(pairRegex), words: [...new Set(pairs.filter((pair) => pair.length === 1).map((pair) => pair[0]))] });
  }
  return cache.get(patterns);
}

export const holdsLockedToken = (text, patterns) => holdsSegment(text, segmentTest(patterns));
