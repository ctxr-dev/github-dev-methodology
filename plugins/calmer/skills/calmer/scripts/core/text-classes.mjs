import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const REFUSED_CLASSES = Object.freeze(["Cc", "Cf", "Zl", "Zp", "Co", "Cn"]);
export const COMBINING_MARKS_MAX = 4;

const TABLE_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "assets", "data", "unicode", "unicode-classes.json");
const TABLE_VERSION = 1;
const LAST_CODE_POINT = 0x10ffff;
const ASCII_LIMIT = 0x80;
const CATEGORIES = new Set(["Cc", "Cf", "Cn", "Co", "Cs", "Ll", "Lm", "Lo", "Lt", "Lu", "Mc", "Me", "Mn", "Nd", "Nl", "No", "Pc", "Pd", "Pe", "Pf", "Pi", "Po", "Ps", "Sc", "Sk", "Sm", "So", "Zl", "Zp", "Zs"]);
const REFUSED = new Set(REFUSED_CLASSES);
const SPACE = 0x20;
const JOINERS = new Set([0x200c, 0x200d]);
const KEYCAP = 0x20e3;
const LISTED = new Set([0x5b, 0x5d, 0x5c]);
const AMPERSAND = 0x26;
const NUMBER_SIGN = 0x23;
const MODIFIERS = { first: 0x1f3fb, last: 0x1f3ff };

let loaded = null;

function damaged(reason) {
  return new Error(`calmer: the Unicode class table is damaged: ${reason}`);
}

function checkedRuns(runs) {
  if (!Array.isArray(runs) || runs.length === 0) throw damaged("it holds no runs");
  let previous = -1;
  for (const run of runs) {
    const [start, category] = Array.isArray(run) ? run : [];
    if (!Number.isInteger(start) || start <= previous || start > LAST_CODE_POINT) throw damaged(`a run starts out of order at ${start}`);
    if (!CATEGORIES.has(category)) throw damaged(`"${category}" is not a general category`);
    previous = start;
  }
  if (runs[0][0] !== 0) throw damaged("the first run does not start at U+0000");
  return runs;
}

function checkedRanges(ranges) {
  if (!Array.isArray(ranges)) throw damaged("it holds no pictographic ranges");
  let previous = -1;
  for (const range of ranges) {
    const [start, end] = Array.isArray(range) ? range : [];
    if (!Number.isInteger(start) || !Number.isInteger(end) || start > end || start <= previous || end > LAST_CODE_POINT) throw damaged(`a range is out of order at ${start}`);
    previous = end;
  }
  return ranges;
}

function runIndex(starts, code) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >>> 1;
    if (starts[middle] <= code) low = middle;
    else high = middle - 1;
  }
  return low;
}

function parseTable(text) {
  const table = JSON.parse(text);
  if (table?.v !== TABLE_VERSION) throw damaged(`version ${table?.v} is not ${TABLE_VERSION}`);
  const runs = checkedRuns(table.runs);
  const ranges = checkedRanges(table.pictographic);
  const starts = Uint32Array.from(runs, (run) => run[0]);
  const names = runs.map((run) => run[1]);
  const ascii = Array.from({ length: ASCII_LIMIT }, (_, code) => names[runIndex(starts, code)]);
  return { starts, names, ascii, ranges: Uint32Array.from(ranges.flat()) };
}

function data() {
  if (loaded === null) loaded = parseTable(readFileSync(TABLE_FILE, "utf8"));
  return loaded;
}

function categoryOf(code) {
  const { starts, names, ascii } = data();
  return code < ASCII_LIMIT ? ascii[code] : names[runIndex(starts, code)];
}

function pictographicCode(code) {
  const { ranges } = data();
  let low = 0;
  let high = ranges.length / 2 - 1;
  while (low <= high) {
    const middle = (low + high) >>> 1;
    if (code < ranges[middle * 2]) high = middle - 1;
    else if (code > ranges[middle * 2 + 1]) low = middle + 1;
    else return true;
  }
  return false;
}

function firstCodePoint(char) {
  if (typeof char !== "string" || char.length === 0) throw new TypeError("calmer: classify takes a string that holds one character");
  return char.codePointAt(0);
}

export const classify = (char) => categoryOf(firstCodePoint(char));

export const isPictographic = (char) => pictographicCode(firstCodePoint(char));

const isMark = (code) => categoryOf(code)[0] === "M";
const isLetter = (code) => categoryOf(code)[0] === "L";
const isModifier = (code) => code >= MODIFIERS.first && code <= MODIFIERS.last;

function baseBefore(codes, index) {
  let position = index - 1;
  while (position >= 0 && isMark(codes[position])) position -= 1;
  return position >= 0 ? codes[position] : undefined;
}

function joinerAllowed(codes, index) {
  const next = codes[index + 1];
  const base = baseBefore(codes, index);
  if (next === undefined || base === undefined) return false;
  if (isLetter(base) && isLetter(next)) return true;
  return (pictographicCode(base) || isModifier(base)) && pictographicCode(next);
}

function plainRefusal(code, category) {
  if (code === KEYCAP || pictographicCode(code)) return "emoji";
  if (category[0] === "S") return "symbol";
  return LISTED.has(code) ? "listed" : null;
}

function baseRefusal(codes, index, category, markRun) {
  const code = codes[index];
  if (category === "Cs") return "class:Cs";
  if (JOINERS.has(code)) return joinerAllowed(codes, index) ? null : `class:${category}`;
  if (category[0] === "M") return markRun > COMBINING_MARKS_MAX ? "marks" : null;
  return REFUSED.has(category) || (category === "Zs" && code !== SPACE) ? `class:${category}` : null;
}

function decode(text) {
  const codes = new Uint32Array(text.length);
  const offsets = new Uint32Array(text.length);
  let count = 0;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.codePointAt(index);
    codes[count] = code;
    offsets[count] = index;
    count += 1;
    if (code > 0xffff) index += 1;
  }
  return { codes: codes.subarray(0, count), offsets };
}

export function findRefused(text, { plain = false } = {}) {
  if (typeof text !== "string") throw new TypeError("calmer: findRefused takes a string");
  const { codes, offsets } = decode(text);
  const findings = [];
  let markRun = 0;
  for (let index = 0; index < codes.length; index += 1) {
    const code = codes[index];
    const category = categoryOf(code);
    markRun = category[0] === "M" ? markRun + 1 : 0;
    if (plain && code === AMPERSAND && codes[index + 1] === NUMBER_SIGN) {
      findings.push({ index: offsets[index], length: 2, reason: "pair" });
      index += 1;
      markRun = 0;
      continue;
    }
    const reason = baseRefusal(codes, index, category, markRun) ?? (plain ? plainRefusal(code, category) : null);
    if (reason !== null) findings.push({ index: offsets[index], length: code > 0xffff ? 2 : 1, reason });
  }
  return findings;
}

const unitEscape = (unit) => `\\u${unit.toString(16).padStart(4, "0")}`;

function escaped(text, index, length) {
  return Array.from({ length }, (_, offset) => unitEscape(text.charCodeAt(index + offset))).join("");
}

export function escapeRefused(text, options) {
  const findings = findRefused(text, options);
  let output = "";
  let cursor = 0;
  for (const { index, length } of findings) {
    output += text.slice(cursor, index) + escaped(text, index, length);
    cursor = index + length;
  }
  return output + text.slice(cursor);
}
