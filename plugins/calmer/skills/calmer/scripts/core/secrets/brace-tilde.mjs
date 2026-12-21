import { homedir, userInfo } from "node:os";
import { transferFiles } from "./transfer-carriers.mjs";

export const MAX_ALTERNATIVES = 256;
export const HOLD_HOME = "a home folder that cannot be resolved";
export const HOLD_BRACES = "a brace list that is too long to read";

const OVERFLOW = Symbol("overflow");
const NUMBER = /^[+-]?\d+$/;
const LETTER = /^[A-Za-z]$/;
const PADDED = /^[+-]?0\d/;
const SIGN = /^[+-]/;
const LITERAL_TILDE = new Set(["socat"]);

function closeOf(text, open) {
  let depth = 0;
  for (let at = open; at < text.length; at += 1) {
    if (text[at] === "\\") at += 1;
    else if (text[at] === "{") depth += 1;
    else if (text[at] === "}" && (depth -= 1) === 0) return at;
  }
  return -1;
}

function commaParts(body) {
  const parts = [];
  let depth = 0;
  let from = 0;
  for (let at = 0; at < body.length; at += 1) {
    const char = body[at];
    if (char === "\\") at += 1;
    else if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
    else if (char === "," && depth === 0) {
      parts.push(body.slice(from, at));
      from = at + 1;
    }
  }
  parts.push(body.slice(from));
  return parts;
}

function padded(value, width) {
  const digits = String(Math.abs(value)).padStart(width, "0");
  return value < 0 ? `-${digits}` : digits;
}

function numbers(first, last, step) {
  const from = Number(first);
  const to = Number(last);
  const count = Math.floor(Math.abs(to - from) / step) + 1;
  if (!(count <= MAX_ALTERNATIVES)) return OVERFLOW;
  const width = PADDED.test(first) || PADDED.test(last) ? Math.max(first.replace(SIGN, "").length, last.replace(SIGN, "").length) : 0;
  const direction = to >= from ? 1 : -1;
  return Array.from({ length: count }, (_, index) => padded(from + direction * step * index, width));
}

function letters(first, last, step) {
  const from = first.charCodeAt(0);
  const to = last.charCodeAt(0);
  const direction = to >= from ? 1 : -1;
  const count = Math.floor(Math.abs(to - from) / step) + 1;
  return Array.from({ length: count }, (_, index) => String.fromCharCode(from + direction * step * index));
}

function sequenceOf(body) {
  const parts = body.split("..");
  if (parts.length < 2 || parts.length > 3) return null;
  const [first, last, stride] = parts;
  if (stride !== undefined && !NUMBER.test(stride)) return null;
  const step = Math.abs(Number(stride ?? 1)) || 1;
  if (NUMBER.test(first) && NUMBER.test(last)) return numbers(first, last, step);
  return LETTER.test(first) && LETTER.test(last) ? letters(first, last, step) : null;
}

function alternativesOf(body) {
  const parts = commaParts(body);
  return parts.length > 1 ? parts : sequenceOf(body);
}

function firstGroup(text) {
  for (let open = 0; open < text.length; open += 1) {
    if (text[open] === "\\") open += 1;
    else if (text[open] === "{" && text[open - 1] !== "$") {
      const close = closeOf(text, open);
      if (close < 0) continue;
      const parts = alternativesOf(text.slice(open + 1, close));
      if (parts === OVERFLOW) return OVERFLOW;
      if (parts !== null) return { prefix: text.slice(0, open), parts, suffix: text.slice(close + 1) };
    }
  }
  return null;
}

export function expandBraces(text) {
  const group = firstGroup(text);
  if (group === null) return [text];
  if (group === OVERFLOW) return OVERFLOW;
  const found = [];
  for (const part of group.parts) {
    const inner = expandBraces(group.prefix + part + group.suffix);
    if (inner === OVERFLOW) return OVERFLOW;
    found.push(...inner);
    if (found.length > MAX_ALTERNATIVES) return OVERFLOW;
  }
  return found;
}

export function wordVariants(words) {
  const variants = [words];
  for (let at = 1; at < words.length; at += 1) {
    if (!words[at].includes("{")) continue;
    const alternatives = expandBraces(words[at]);
    if (alternatives === OVERFLOW) return { variants, hold: HOLD_BRACES };
    if (alternatives.length === 1 && alternatives[0] === words[at]) continue;
    for (const alternative of alternatives) variants.push(words.map((word, index) => (index === at ? alternative : word)));
    if (variants.length > MAX_ALTERNATIVES) return { variants: variants.slice(0, MAX_ALTERNATIVES), hold: HOLD_BRACES };
  }
  return { variants, hold: null };
}

const homeOf = (env) => (typeof env.HOME === "string" && env.HOME !== "" ? env.HOME : homedir());

function loginName(env) {
  if (typeof env.USER === "string" && env.USER !== "") return env.USER;
  try {
    return userInfo().username;
  } catch {
    return "";
  }
}

function tildeBase(name, env, cwd) {
  if (name === "") return homeOf(env);
  if (name === "+") return typeof env.PWD === "string" && env.PWD !== "" ? env.PWD : cwd;
  if (name === "-") return typeof env.OLDPWD === "string" && env.OLDPWD !== "" ? env.OLDPWD : null;
  return name === loginName(env) ? homeOf(env) : null;
}

export function tildePaths(path, { env, cwd }) {
  if (!path.startsWith("~")) return { paths: [path], hold: null };
  const slash = path.indexOf("/");
  const base = tildeBase(slash < 0 ? path.slice(1) : path.slice(1, slash), env, cwd);
  if (base === null) return { paths: [path], hold: HOLD_HOME };
  return { paths: [base + (slash < 0 ? "" : path.slice(slash)), path], hold: null };
}

export function carrierPaths(words, { forced, lenient, ctx, expand }) {
  if (!lenient) return transferFiles(words, forced).map((path) => ({ path: expand(path) }));
  const { variants, hold } = wordVariants(words);
  const found = hold === null ? [] : [{ hold }];
  const seen = new Set();
  const tilde = !LITERAL_TILDE.has(words[0]);
  for (const variant of variants) {
    for (const raw of transferFiles(variant, forced)) {
      const given = tilde ? tildePaths(raw, ctx) : { paths: [raw], hold: null };
      if (given.hold !== null) found.push({ hold: given.hold });
      for (const path of given.paths.map(expand)) {
        if (seen.has(path)) continue;
        seen.add(path);
        found.push({ path });
      }
    }
  }
  return found;
}
