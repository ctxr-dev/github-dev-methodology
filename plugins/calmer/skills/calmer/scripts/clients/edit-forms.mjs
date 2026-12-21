import { fileURLToPath } from "node:url";

export const UNREADABLE_PATH = "$(unreadable path field)";

const BLANK = "\\s\\u0085";
const SLOPPY_OPEN = /^@@:open(?![A-Za-z0-9_])(.*)$/is;
const MAGIC_HEADER = /^# +(\S.*)$/s;
const STAR_HEADER = new RegExp(`^\\*{3}[${BLANK}]*(?:(?:add|update|delete|edit)[${BLANK}]*file|move[${BLANK}]*to)(?![A-Za-z0-9_])(.*)$`, "is");
const STAR_COLON = new RegExp(`^[${BLANK}]*:(.*)$`, "s");
const SECTION_HEADER = /^\[(.*)\]$/s;
const SECTION_TAG = /#[0-9A-Fa-f]{4}$/;
const SECTION_MOVE = new RegExp(`^MV[${BLANK}]+(.+)$`, "s");
const ALL_SUFFIX = / all$/i;
const HASHLINE_HEADER = /^\[(?:([^]+)#[0-9A-Fa-f]{4}|([^#]+))\]$/;
const LEADING_COLON = /^:(?=[/\\~]|\.\.?[/\\]|[A-Za-z]:)/;
const UNICODE_SPACES = /[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g;
const ESCAPED_CHARACTER = /\\([ \t"'(){}[\]])/g;
const LINE_END = /[\r\u2028\u2029]/;
const FILE_URL = /^file:\/\//i;

const isQuoted = (text) => text.length > 1 && "\"'".includes(text[0]) && text.endsWith(text[0]);
const isBlank = (char) => char === "\u0085" || char.trim() === "";

export function trimBlanks(text) {
  let start = 0;
  let end = text.length;
  while (start < end && isBlank(text[start])) start += 1;
  while (end > start && isBlank(text[end - 1])) end -= 1;
  return text.slice(start, end);
}

function jsonString(text) {
  try {
    const value = JSON.parse(text);
    return typeof value === "string" ? [value] : [];
  } catch {
    return [];
  }
}

function written(text) {
  const trimmed = trimBlanks(text);
  if (!isQuoted(trimmed)) return [trimmed];
  return [trimmed, trimmed.slice(1, -1).replace(/\\([\s\S])/g, "$1"), ...jsonString(trimmed)];
}

function fileUrlPath(path) {
  if (!FILE_URL.test(path)) return path;
  try {
    return fileURLToPath(path);
  } catch {
    return UNREADABLE_PATH;
  }
}

const unbracketed = (path) => HASHLINE_HEADER.exec(path.trimEnd())?.slice(1).find((part) => part !== undefined) ?? path;

const SPELLING_STEPS = Object.freeze([
  unbracketed,
  (path) => path.replace(LEADING_COLON, ""),
  (path) => (path.startsWith("@") ? path.slice(1) : path),
  (path) => path.replace(UNICODE_SPACES, " "),
  fileUrlPath,
  (path) => path.replace(ESCAPED_CHARACTER, "$1"),
  (path) => path.split(LINE_END, 1)[0],
  trimBlanks,
]);

function headerOf(line) {
  const sloppy = SLOPPY_OPEN.exec(line);
  if (sloppy !== null) return { real: true, texts: [sloppy[1]] };
  const star = STAR_HEADER.exec(line);
  if (star !== null) {
    const text = STAR_COLON.exec(star[1])?.[1] ?? "";
    return { real: true, texts: [text, trimBlanks(text).replace(ALL_SUFFIX, "")] };
  }
  const section = SECTION_HEADER.exec(line);
  if (section !== null) return { real: true, texts: [SECTION_TAG.test(section[1]) ? section[1].slice(0, -5) : section[1]] };
  const move = SECTION_MOVE.exec(line);
  if (move !== null) return { real: true, texts: [move[1]] };
  const magic = MAGIC_HEADER.exec(line);
  return magic === null ? null : { real: false, texts: [magic[1]] };
}

const named = (texts) => texts.flatMap(written).filter((path) => path !== "");

function readHeaders(text, found) {
  let atHead = true;
  for (const raw of text.split("\n")) {
    const line = trimBlanks(raw);
    if (line === "") continue;
    const header = headerOf(line);
    if (header !== null) {
      found.paths.push(...named(header.texts));
      found.unreadable ||= named(header.texts.slice(0, 1)).length === 0;
      found.real ||= header.real || atHead;
    }
    atHead = false;
  }
}

export function patchHeaders(input) {
  const found = { paths: [], unreadable: false, real: false };
  for (const text of [input.command, input.input]) if (typeof text === "string") readHeaders(text, found);
  return found;
}

export function pathSpellings(path) {
  const spellings = new Set([path]);
  const pending = [path];
  while (pending.length > 0) {
    const current = pending.pop();
    for (const step of SPELLING_STEPS) {
      const next = step(current);
      if (next !== "" && !spellings.has(next)) {
        spellings.add(next);
        pending.push(next);
      }
    }
  }
  return [...spellings];
}
