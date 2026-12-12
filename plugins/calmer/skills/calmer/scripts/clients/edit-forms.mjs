import { fileURLToPath } from "node:url";

export const UNREADABLE_PATH = "$(unreadable path field)";

const SLOPPY_OPEN = /^[ \t]*@@:open(?![A-Za-z0-9_])[ \t]*(.*?)[ \t]*$/gim;
const MAGIC_HEADER = /^# +(\S.*?)\s*$/gm;
const HASHLINE_HEADER = /^\[(?:([^]+)#[0-9A-Fa-f]{4}|([^#]+))\]$/;
const LEADING_COLON = /^:(?=[/\\~]|\.\.?[/\\]|[A-Za-z]:)/;
const UNICODE_SPACES = /[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g;
const ESCAPED_CHARACTER = /\\([ \t"'(){}[\]])/g;
const FILE_URL = /^file:\/\//i;

const isQuoted = (text) => text.length > 1 && "\"'".includes(text[0]) && text.endsWith(text[0]);

function jsonString(text) {
  try {
    const value = JSON.parse(text);
    return typeof value === "string" ? [value] : [];
  } catch {
    return [];
  }
}

function written(text) {
  const trimmed = text.trim();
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
  (path) => path.trim(),
]);

export const headerPaths = (text) => [...text.matchAll(SLOPPY_OPEN), ...text.matchAll(MAGIC_HEADER)].flatMap((found) => written(found[1])).filter((path) => path !== "");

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
