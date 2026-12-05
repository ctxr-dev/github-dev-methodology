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

const HEADER = /^The ledger holds (\d+) rows: (\d+) decisions \((\d+) active, (\d+) history, (\d+) deferred\) and (\d+) plan readings\.$/;
const TABLE_ROW = /^\|[a-z][a-z0-9-]*\|\[[^\]]+\]\(decisions\/([a-zA-Z0-9_-]+\.md)\)\|D(\d{3,}) to D(\d{3,})\|(\d+)\|(\d+)\|(\d+)\|(\d+)\|(\d+)\|$/;
const pad = (n) => `D${String(n).padStart(3, "0")}`;

function fileStats(rows) {
  const byFile = new Map();
  for (const row of rows.values()) {
    if (row.file === INDEX) continue;
    if (!byFile.has(row.file)) {
      byFile.set(row.file, { min: Infinity, max: -Infinity, rows: 0, active: 0, history: 0, deferred: 0, readings: 0 });
    }
    const entry = byFile.get(row.file);
    const id = Number(row.id.slice(1));
    entry.min = Math.min(entry.min, id);
    entry.max = Math.max(entry.max, id);
    entry.rows += 1;
    entry[row.status === "plan-reading" ? "readings" : row.status] += 1;
  }
  return byFile;
}

function totalsOf(rows) {
  const totals = { rows: 0, active: 0, history: 0, deferred: 0, readings: 0 };
  for (const row of rows.values()) {
    totals.rows += 1;
    totals[row.status === "plan-reading" ? "readings" : row.status] += 1;
  }
  return totals;
}

function headerFindings(lines, rows) {
  const line = lines.find((text) => HEADER.test(text));
  if (!line) return [`${INDEX}: no "The ledger holds N rows: ..." header line`];
  const [, totalRows, decisions, active, history, deferred, readings] = HEADER.exec(line).map(Number);
  const totals = totalsOf(rows);
  const checks = [
    ["rows", totalRows, totals.rows],
    ["decisions", decisions, totals.rows - totals.readings],
    ["active", active, totals.active],
    ["history", history, totals.history],
    ["deferred", deferred, totals.deferred],
    ["plan readings", readings, totals.readings],
  ];
  return checks.filter(([, published, actual]) => published !== actual)
    .map(([label, published, actual]) => `${INDEX} header: says ${published} ${label}, the ledger has ${actual}`);
}

function tableFindings(lines, rows) {
  const byFile = fileStats(rows);
  const seen = new Set();
  const findings = [];
  for (const line of lines) {
    const match = TABLE_ROW.exec(line);
    if (!match) continue;
    const [, name, minStr, maxStr, rowsStr, activeStr, historyStr, deferredStr, readingsStr] = match;
    const file = `${FOLDER}/${name}`;
    seen.add(file);
    const entry = byFile.get(file);
    if (!entry) {
      findings.push(`${INDEX} table: lists ${file}, which has no ledger rows`);
      continue;
    }
    const checks = [
      ["ID range", `${pad(entry.min)} to ${pad(entry.max)}`, `D${minStr} to D${maxStr}`],
      ["Rows", entry.rows, Number(rowsStr)],
      ["Active", entry.active, Number(activeStr)],
      ["History", entry.history, Number(historyStr)],
      ["Deferred", entry.deferred, Number(deferredStr)],
      ["Readings", entry.readings, Number(readingsStr)],
    ];
    findings.push(...checks.filter(([, expected, published]) => `${expected}` !== `${published}`)
      .map(([label, expected, published]) => `${INDEX} table: ${file} ${label} says ${published}, the ledger has ${expected}`));
  }
  for (const file of byFile.keys()) {
    if (!seen.has(file)) findings.push(`${INDEX} table: has no row for ${file}`);
  }
  return findings;
}

export function indexFindings(root, rows) {
  const path = join(root, INDEX);
  if (!existsSync(path)) return [`${INDEX} is missing`];
  const lines = readFileSync(path, "utf8").split("\n");
  return [...headerFindings(lines, rows), ...tableFindings(lines, rows)];
}
