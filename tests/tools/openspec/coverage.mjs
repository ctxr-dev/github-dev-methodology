import { pathToFileURL } from "node:url";
import { COVERAGE_FOLDER, loadMappings, loadPlanUnits } from "./lib/conversion-data.mjs";
import { loadLedger } from "./lib/ledger.mjs";
import { readSpecs } from "./lib/spec-inventory.mjs";
import { requirementEntries } from "./lib/spec-text.mjs";

export const name = "coverage";

const IMPLEMENTS_LINE = /^(?:[-*+]\s+)?(?:\*\*)?Implements(?:\*\*)?:/;
const DEFINING_KINDS = new Set(["requirements", "added", "renamed-to"]);

const isUnit = ({ text }) => !IMPLEMENTS_LINE.test(text.trim());

function definedNames({ main, active, archived }) {
  const deltas = [...active, ...archived].flatMap((change) => change.deltas);
  return new Set([...main, ...deltas]
    .flatMap(({ doc }) => requirementEntries(doc))
    .filter(({ kind }) => DEFINING_KINDS.has(kind))
    .map((entry) => entry.name));
}

function duplicateUnitFindings(units) {
  const first = new Map();
  return units.flatMap(({ id, file }) => {
    const earlier = first.get(id);
    if (earlier === undefined) first.set(id, file);
    return earlier === undefined ? [] : [`${file}: unit ${id} is listed twice: ${earlier} and ${file}`];
  });
}

function ledgerIdProblem(rows, id, status) {
  const row = rows.get(id);
  if (!row) return "which is not in the ledger";
  if (row.status !== status) return `whose status is ${row.status}, not ${status}`;
  if (status === "history" && row.supersededBy.length === 0) return "which has no superseding ID";
  return undefined;
}

function idFindings(where, label, ids, rows, status) {
  return ids.flatMap((id) => {
    const problem = ledgerIdProblem(rows, id, status);
    return problem ? [`${where} maps ${label} ID ${id}, ${problem}`] : [];
  });
}

function mappingFindings({ file, unit, requirements = [], decisions = [], history = [], deferred = [] }, names, rows) {
  const where = `${file}: unit ${unit}`;
  return [
    ...requirements.filter((required) => !names.has(required)).map((required) => `${where} maps requirement "${required}", which no change defines`),
    ...decisions.filter((id) => !rows.has(id)).map((id) => `${where} maps decision ${id}, which is not in the ledger`),
    ...idFindings(where, "history", history, rows, "history"),
    ...idFindings(where, "deferred", deferred, rows, "deferred"),
  ];
}

export async function check({ root }) {
  const plan = loadPlanUnits(root);
  const coverage = loadMappings(root);
  const { rows } = loadLedger(root);
  const names = definedNames(readSpecs(root));
  const units = plan.units.filter(isUnit);
  const mapped = new Set(coverage.mappings.map(({ unit }) => unit));
  return [
    ...plan.problems,
    ...coverage.problems,
    ...duplicateUnitFindings(units),
    ...units.filter(({ id }) => !mapped.has(id)).map(({ id, file }) => `${file}: unit ${id} is not mapped in ${COVERAGE_FOLDER}`),
    ...coverage.mappings.flatMap((mapping) => mappingFindings(mapping, names, rows)),
  ];
}

async function main() {
  const findings = await check({ root: process.cwd() });
  if (findings.length === 0) {
    console.log("coverage: ok");
    return;
  }
  console.error(findings.join("\n"));
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
