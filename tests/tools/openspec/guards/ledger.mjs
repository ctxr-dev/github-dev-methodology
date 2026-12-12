import { indexFindings, loadLedger } from "../lib/ledger.mjs";
import { requirementLengthFindings } from "../lib/requirement-length.mjs";
import { readSpecs } from "../lib/spec-inventory.mjs";
import { blocksOfKinds, decisionLines } from "../lib/spec-text.mjs";

export const name = "ledger";

function citationsIn(spec, kinds) {
  return blocksOfKinds(spec.doc, kinds).flatMap(({ block }) =>
    decisionLines(spec.doc, block).flatMap(({ line, ids }) => ids.map((id) => ({ id, file: spec.file, line }))));
}

function citations({ main, active }) {
  return [
    ...main.flatMap((spec) => citationsIn(spec, ["requirements"])),
    ...active.flatMap(({ deltas }) => deltas.flatMap((spec) => citationsIn(spec, ["added", "modified"]))),
  ];
}

function citationFindings(cited, rows) {
  return cited.flatMap(({ id, file, line }) => {
    const row = rows.get(id);
    if (!row) return [`${file}:${line}: **Decisions** cites ${id}, which is not in the ledger`];
    if (row.status === "deferred") return [`${file}:${line}: ${id} is deferred and this requirement cites it`];
    return [];
  });
}

function rowFindings(row, rows, citedIds) {
  const where = `${row.file}:${row.line}`;
  const cited = citedIds.has(row.id);
  const findings = [];
  if (row.status === "active" && !cited) findings.push(`${where}: ${row.id} is active and no requirement cites it`);
  if (row.status === "history") {
    for (const by of row.supersededBy.filter((id) => !rows.has(id))) {
      findings.push(`${where}: ${row.id} is superseded by ${by}, which is not in the ledger`);
    }
    if (row.supersededBy.length === 0 && !cited) findings.push(`${where}: ${row.id} is history and has no superseding ID`);
  }
  if (row.status === "deferred" && row.pointer === undefined) {
    findings.push(`${where}: ${row.id} is deferred and has no "**v2.1 (§17):**" line with a clause`);
  }
  return findings;
}

export async function check({ root }) {
  const { rows, problems } = loadLedger(root);
  if (rows.size === 0) return [...problems, "no ledger rows found in docs/decisions.md or docs/decisions/*.md"];
  const specs = readSpecs(root);
  const cited = citations(specs);
  const citedIds = new Set(cited.map(({ id }) => id));
  return [
    ...problems,
    ...indexFindings(root, rows),
    ...requirementLengthFindings(specs),
    ...citationFindings(cited, rows),
    ...[...rows.values()].flatMap((row) => rowFindings(row, rows, citedIds)),
  ];
}
