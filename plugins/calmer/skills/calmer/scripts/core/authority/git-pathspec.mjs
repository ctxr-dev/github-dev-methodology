import { isAbsolute } from "node:path";
import { DYNAMIC_STAR, expandBraces, splitComponents, startsWithComponents } from "./path-glob.mjs";
import { valueOf } from "./rows-kit.mjs";

const SHORT_MAGIC = new Map([["/", "top"], ["!", "exclude"], ["^", "exclude"]]);
const LONG_MAGIC = new Set(["top", "literal", "icase", "glob", "exclude", "attr"]);
const GLOB_SYNTAX = new Set(["*", "?", "/", ".", ":", DYNAMIC_STAR]);
const LIVE_TEXT = /[$`]/;
const UNBOUNDED_BRACES = "*";
const EVERYTHING_HERE = Object.freeze({ magic: new Set(), pattern: "." });
const EVERYTHING_FROM_TOP = Object.freeze({ magic: new Set(["top"]), pattern: "" });

const plain = (pattern) => ({ magic: new Set(), pattern });

function shortMagic(text) {
  const magic = new Set();
  let at = 1;
  while (SHORT_MAGIC.has(text[at])) {
    magic.add(SHORT_MAGIC.get(text[at]));
    at += 1;
  }
  return { magic, pattern: text.slice(text[at] === ":" ? at + 1 : at) };
}

function longMagic(text) {
  const close = text.indexOf(")");
  if (close < 0) return plain(text);
  const names = text.slice(2, close).split(",").map((item) => item.split(":")[0]);
  return { magic: new Set(names.filter((name) => LONG_MAGIC.has(name))), pattern: text.slice(close + 1) };
}

export function parsePathspec(text) {
  if (!text.startsWith(":")) return plain(text);
  return text[1] === "(" ? longMagic(text) : shortMagic(text);
}

function classEnd(pattern, from) {
  let at = from + 1;
  if (pattern[at] === "!" || pattern[at] === "^") at += 1;
  if (pattern[at] === "]") at += 1;
  while (at < pattern.length) {
    const posixEnd = pattern.startsWith("[:", at) ? pattern.indexOf(":]", at + 2) : -1;
    if (posixEnd >= 0) at = posixEnd + 2;
    else if (pattern[at] === "]") return at;
    else at += pattern[at] === "\\" ? 2 : 1;
  }
  return -1;
}

export function namesAFile(pattern) {
  for (let at = 0; at < pattern.length; at += 1) {
    const end = pattern[at] === "[" ? classEnd(pattern, at) : -1;
    if (end >= 0) at = end;
    else if (!GLOB_SYNTAX.has(pattern[at])) return true;
  }
  return false;
}

export function pathspecsOf(operands) {
  return operands.flatMap((word) => {
    const text = valueOf(word);
    if (LIVE_TEXT.test(text)) return [];
    return word.flags?.brace === true ? (expandBraces(text) ?? [UNBOUNDED_BRACES]) : [text];
  });
}

const reachesEverything = (parts, magic) => parts.length === 0 || (!magic.has("literal") && !namesAFile(parts.join("/")));

function absoluteOf(pattern, base, home) {
  if (pattern === "~" || pattern.startsWith("~/")) return typeof home === "string" ? `${home}/${pattern.slice(1)}` : null;
  return isAbsolute(pattern) ? pattern : `${base}/${pattern}`;
}

function partsBelowRoots(absolute, { roots, spellingsOf }) {
  return spellingsOf(absolute).flatMap((spelling) => roots.filter((root) => startsWithComponents(spelling, root)).map((root) => spelling.slice(root.length)));
}

const insideLease = (placement) => partsBelowRoots(placement.base, placement).length > 0;

function reaches({ magic, pattern }, placement) {
  if (magic.has("top")) return insideLease(placement) && reachesEverything(splitComponents(pattern), magic);
  const absolute = absoluteOf(pattern, placement.base, placement.home);
  return absolute !== null && partsBelowRoots(absolute, placement).some((parts) => reachesEverything(parts, magic));
}

function effectiveSpecs(specs) {
  const included = specs.filter((spec) => !spec.magic.has("exclude"));
  if (included.length > 0 || specs.length === 0) return included;
  return specs.some((spec) => spec.magic.has("top")) ? [EVERYTHING_HERE, EVERYTHING_FROM_TOP] : [EVERYTHING_HERE];
}

export function pathspecsReachRoot({ pathspecs, fromFile, base, home, roots, spellingsOf }) {
  const placement = { base, home, roots, spellingsOf };
  if (fromFile && insideLease(placement)) return true;
  return effectiveSpecs(pathspecs.map(parsePathspec)).some((spec) => reaches(spec, placement));
}
