import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fenceMask, splitLines } from "./spec-text.mjs";

const INDEX = "docs/decisions.md";
const FOLDER = "docs/decisions";
const ROW = /^- \*\*(D\d{3,})\*\* `(active|history|deferred|plan-reading)`(?: \(superseded by (D\d{3,}(?:, D\d{3,})*)\))?(?: |$)/;
const ROW_SHAPED = /^- \*\*D\d/;
const POINTER = /^\s+- \*\*v2\.1 \(§17\):\*\*[ \t]*(\S.*?)\s*$/;

function ledgerFiles(root) {
  const folder = join(root, FOLDER);
  const children = existsSync(folder)
    ? readdirSync(folder, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
        .map((entry) => `${FOLDER}/${entry.name}`)
        .sort()
    : [];
  return [INDEX, ...children].filter((file) => existsSync(join(root, file)));
}

function addRow(rows, problems, row) {
  const first = rows.get(row.id);
  if (first) {
    problems.push(`${row.id} is defined twice: ${first.file}:${first.line} and ${row.file}:${row.line}`);
    return undefined;
  }
  rows.set(row.id, row);
  return row;
}

function parseFile(root, file, rows, problems) {
  const lines = splitLines(readFileSync(join(root, file), "utf8"));
  const fenced = fenceMask(lines);
  let current;
  lines.forEach((text, index) => {
    if (fenced[index]) return;
    const line = index + 1;
    const match = ROW.exec(text);
    if (match) {
      const supersededBy = match[3] ? match[3].split(", ") : [];
      current = addRow(rows, problems, { id: match[1], status: match[2], supersededBy, file, line, pointer: undefined });
    } else if (ROW_SHAPED.test(text)) {
      problems.push(`${file}:${line}: not a ledger row: ${text.slice(0, 60)}`);
      current = undefined;
    } else if (/^\S/.test(text)) {
      current = undefined;
    } else if (current) {
      current.pointer = POINTER.exec(text)?.[1] ?? current.pointer;
    }
  });
}

export function loadLedger(root) {
  const rows = new Map();
  const problems = [];
  for (const file of ledgerFiles(root)) parseFile(root, file, rows, problems);
  return { rows, problems };
}
