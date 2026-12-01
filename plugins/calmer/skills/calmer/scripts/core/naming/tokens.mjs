import { NamingError } from "./errors.mjs";

export const NAMES = Object.freeze(["key", "type", "scope", "title", "repo", "user"]);
export const KINDS = Object.freeze(["branch", "title", "body"]);
export const FREE_TEXT = Object.freeze(["title", "scope", "repo", "user"]);
export const NAMES_TEXT = "key, type, scope, title, repo and user";
export const BRANCH_TITLE_LIMIT = 60;
export const MAX_VALUE_LENGTH = 4096;

const BOUNDARY = Object.freeze({ branch: /[-_.]/u, title: /\s/u, body: /\s/u });
const TRAILING = Object.freeze({ branch: /[-_.]+$/u, title: /\s+$/u, body: /\s+$/u });
const LETTERS = /[\u00df\u00e6\u0153\u00f8\u0142\u0111\u00f0\u00fe\u00c6\u0152\u00d8\u0141\u0110\u00d0\u00de]/gu;
const LETTER_FORMS = Object.freeze({ "\u00df": "ss", "\u00e6": "ae", "\u0153": "oe", "\u00f8": "o", "\u0142": "l", "\u0111": "d", "\u00f0": "d", "\u00fe": "th" });

export function parseTransform(text) {
  if (text === "lower" || text === "hash") return { kind: text };
  const max = /^max([1-9]\d{0,5})$/u.exec(text);
  if (max !== null) return { kind: "max", limit: Number(max[1]) };
  throw new NamingError("unknown-transform", `unknown transform: ${text} (the transforms are lower, hash or max<N>)`);
}

export function cutAtWordEnd(text, limit, kind) {
  const chars = Array.from(text);
  if (chars.length <= limit) return text;
  const boundary = BOUNDARY[kind] ?? BOUNDARY.title;
  const lastBoundary = chars.slice(0, limit).findLastIndex((char) => boundary.test(char));
  const end = boundary.test(chars[limit]) || lastBoundary < 0 ? limit : lastBoundary;
  return chars.slice(0, end).join("").replace(TRAILING[kind] ?? TRAILING.title, "");
}

const transliterate = (text) => text.replace(LETTERS, (char) => {
  const lower = char.toLowerCase();
  const plain = LETTER_FORMS[lower];
  return char === lower ? plain : plain[0].toUpperCase() + plain.slice(1);
});

const fold = (text) => transliterate(text).normalize("NFKD").replace(/\p{M}+/gu, "").replace(/['\u2019]/gu, "");

export const slug = (text) => fold(text).toLowerCase().split(/[^a-z0-9]+/u).filter((word) => word !== "").join("-");

function stripEnds(text) {
  let out = text;
  for (;;) {
    const next = out.replace(/^[.-]+|[.-]+$/gu, "").replace(/\.lock$/iu, "");
    if (next === out) return out;
    out = next;
  }
}

export const branchValue = (text) => stripEnds(fold(text).replace(/[^A-Za-z0-9._-]+/gu, "-").replace(/-{2,}/gu, "-").replace(/\.{2,}/gu, "."));

function bound(text) {
  if (text.length <= MAX_VALUE_LENGTH) return text;
  const cut = text.slice(0, MAX_VALUE_LENGTH);
  return /[\uD800-\uDBFF]$/u.test(cut) ? cut.slice(0, -1) : cut;
}

function plainText(kind, text, transform) {
  const clean = text.replace(/\s+/gu, " ").trim();
  return { text: transform?.kind === "max" ? cutAtWordEnd(clean, transform.limit, kind) : clean };
}

function branchText(name, text, transform) {
  const clean = name === "title" ? slug(text) : branchValue(text);
  const limit = transform?.kind === "max" ? transform.limit : name === "title" ? BRANCH_TITLE_LIMIT : null;
  const cut = limit === null ? clean : cutAtWordEnd(clean, limit, "branch");
  if (cut !== "" || name === "title") return { text: cut };
  return { text: null, reason: `nothing is left of ${JSON.stringify(text)} in letters, digits, dot, dash and underscore` };
}

export function prepare(kind, name, raw, transform) {
  if (raw === undefined || raw === null) return { text: null };
  let text = bound(String(raw));
  if (text.trim() === "") return { text: null };
  if (transform?.kind === "lower") text = text.toLowerCase();
  if (transform?.kind === "hash" && /^\s*#?\d+\s*$/u.test(text)) text = `#${text.replace(/[#\s]/gu, "")}`;
  return kind === "branch" ? branchText(name, text, transform) : plainText(kind, text, transform);
}
