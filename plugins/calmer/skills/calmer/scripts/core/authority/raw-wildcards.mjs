import { holdsLockedCall, joined, segmentTest } from "./raw-tokens.mjs";
import { charge } from "./scan-budget.mjs";

const WINDOW = 6;
const MAX_WORD = 64;
const HOLE = "\u0000";
const TRIGGER = /[$`[?*{]/;
const EXPANSION = /\$\{[^}]*\}?|\$\([^)]*\)?|\$[A-Za-z_][A-Za-z0-9_]*|\$[0-9@*#?!$-]|`[^`]*`?|\[[^\]]*\]?/g;
const SEPARATORS = /[\u0000$`[\]?*{},()]+/;
const SPACINGS = [/\\_/g, /\$\{IFS[^}]*\}|\$IFS(?![A-Za-z0-9_])/g, /[{},]/g];
const LONG_RUN = new RegExp(`[^\\s;&|]{${MAX_WORD + 1},}`, "g");
const NOT_SPELLED = 0;
const PLAIN = 1;
const HIDDEN = 2;

const readingsOf = (text) => new Set([text, ...SPACINGS.map((spacing) => text.replace(spacing, " "))]);

const squashed = (text) => text.replace(LONG_RUN, (run) => (TRIGGER.test(run) ? "$" : "x"));

function describe(word) {
  const base = word.slice(word.lastIndexOf("/") + 1);
  if (!TRIGGER.test(base)) return { text: base, fragments: null };
  return { text: base, fragments: base.replace(EXPANSION, HOLE).split(SEPARATORS).filter((fragment) => fragment !== "") };
}

function spells(word, element) {
  if (word.fragments === null) return word.text === element ? PLAIN : NOT_SPELLED;
  let at = 0;
  for (const fragment of word.fragments) {
    const found = element.indexOf(fragment, at);
    if (found < 0) return NOT_SPELLED;
    at = found + fragment.length;
  }
  return HIDDEN;
}

function reaches(words, pair, from, index, anchored) {
  if (index === pair.length) return anchored;
  const first = index === 0 ? 0 : from + 1;
  const last = index === 0 ? words.length - 1 : Math.min(words.length - 1, from + WINDOW + 1);
  for (let at = first; at <= last; at += 1) {
    const kind = spells(words[at], pair[index]);
    if (kind !== NOT_SPELLED && reaches(words, pair, at, index + 1, anchored || kind === PLAIN)) return true;
  }
  return false;
}

const hasLiteral = (word) => word.fragments !== null && word.fragments.length > 0;

const spelledAlone = (words, element) => words.some((word) => hasLiteral(word) && spells(word, element) === HIDDEN);

const OPENER = /^(?:\$?\(+|[<>`]+)+/;
const CLOSER = /[()<>`]+$/;

const wordsOf = (text) => text.split(/[\s;&|]+/).map((word) => word.replace(OPENER, "").replace(CLOSER, "")).filter((word) => word !== "").map(describe);

function holdsHiddenPair(text, pairs, singles) {
  const squeezed = squashed(text);
  const words = wordsOf(squeezed);
  const cost = Math.ceil(squeezed.length / 64) + 1;
  for (const pair of pairs) {
    charge(cost);
    if (reaches(words, pair, 0, 0, false)) return true;
  }
  return singles.some((element) => charge(cost) !== null && spelledAlone(words, element));
}

export function holdsCouldBeLocked(text, patterns, extraPairs = []) {
  const test = segmentTest(patterns);
  const pairs = [...test.pairs, ...extraPairs];
  return [...readingsOf(text)].some((reading) => holdsLockedCall(reading, patterns) || holdsHiddenPair(joined(reading), pairs, test.words));
}
