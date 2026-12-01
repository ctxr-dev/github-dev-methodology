import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const PINNED_UNICODE = "17.0";
export const TABLE_PATH = "plugins/calmer/skills/calmer/assets/data/unicode/unicode-classes.json";
export const outputs = [TABLE_PATH];

const TABLE_VERSION = 1;
const LAST_CODE_POINT = 0x10ffff;
const SURROGATES = { first: 0xd800, last: 0xdfff };
const PROPERTY_CATEGORIES = ["Cc", "Cf", "Cn", "Co", "Ll", "Lm", "Lo", "Lt", "Lu", "Mc", "Me", "Mn", "Nd", "Nl", "No", "Pc", "Pd", "Pe", "Pf", "Pi", "Po", "Ps", "Sc", "Sk", "Sm", "So", "Zl", "Zp", "Zs"];

const isSurrogate = (code) => code >= SURROGATES.first && code <= SURROGATES.last;

function categoryReader() {
  const tests = PROPERTY_CATEGORIES.map((name) => [name, new RegExp(`^\\p{${name}}$`, "u")]);
  return (code) => {
    if (isSurrogate(code)) return "Cs";
    const char = String.fromCodePoint(code);
    const found = tests.find(([, test]) => test.test(char));
    if (found === undefined) throw new Error(`no general category found for U+${code.toString(16)}`);
    return found[0];
  };
}

function categoryRuns() {
  const categoryOf = categoryReader();
  const runs = [];
  let current = null;
  for (let code = 0; code <= LAST_CODE_POINT; code += 1) {
    const category = categoryOf(code);
    if (category !== current) runs.push([code, category]);
    current = category;
  }
  return runs;
}

function pictographicRanges() {
  const test = /^\p{Extended_Pictographic}$/u;
  const ranges = [];
  let open = null;
  for (let code = 0; code <= LAST_CODE_POINT; code += 1) {
    const inside = !isSurrogate(code) && test.test(String.fromCodePoint(code));
    if (inside && open === null) open = code;
    if (!inside && open !== null) {
      ranges.push([open, code - 1]);
      open = null;
    }
  }
  if (open !== null) ranges.push([open, LAST_CODE_POINT]);
  return ranges;
}

export function deriveTable() {
  return { v: TABLE_VERSION, unicode: process.versions.unicode, runs: categoryRuns(), pictographic: pictographicRanges() };
}

const rows = (items) => items.map((item, index) => `    ${JSON.stringify(item)}${index === items.length - 1 ? "" : ","}`).join("\n");

export function renderTable(table) {
  return [
    "{",
    `  "v": ${table.v},`,
    `  "unicode": ${JSON.stringify(table.unicode)},`,
    '  "runs": [',
    rows(table.runs),
    "  ],",
    '  "pictographic": [',
    rows(table.pictographic),
    "  ]",
    "}",
    "",
  ].join("\n");
}

export async function generate(root) {
  if (process.versions.unicode === PINNED_UNICODE) return new Map([[TABLE_PATH, renderTable(deriveTable())]]);
  const committed = join(root, TABLE_PATH);
  if (!existsSync(committed)) throw new Error(`the class table can be generated only on a Node with Unicode ${PINNED_UNICODE}; this one has ${process.versions.unicode}`);
  return new Map([[TABLE_PATH, readFileSync(committed, "utf8")]]);
}
