import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PACK_MAX_CHARS } from "../../core/context/pack.mjs";
import { GROUPS } from "../../core/status/groups.mjs";
import { ROW_FIELDS } from "../../core/status/row.mjs";

const SCHEMA = "tests/fixtures/contracts/schemas/status.schema.json";
const PACK_DEFAULT = 4000;

function rowProblems(root) {
  const file = join(root, SCHEMA);
  if (!existsSync(file)) return [`${SCHEMA} is missing`];
  const row = JSON.parse(readFileSync(file, "utf8")).$defs?.row;
  const named = Object.keys(row?.properties ?? {});
  const required = row?.required ?? [];
  const problems = [];
  for (const field of ROW_FIELDS) if (!named.includes(field) || !required.includes(field)) problems.push(`the status row field ${field} is not required by the frozen schema`);
  for (const field of named) if (!ROW_FIELDS.includes(field)) problems.push(`the frozen schema names the field ${field} and the status row does not`);
  return problems;
}

function groupProblems(root) {
  const file = join(root, SCHEMA);
  if (!existsSync(file)) return [];
  const named = Object.keys(JSON.parse(readFileSync(file, "utf8")).properties?.data?.properties ?? {});
  return GROUPS.filter((group) => !named.includes(group)).map((group) => `the frozen schema has no group ${group}`);
}

export const checks = [
  { name: "status-context-split: the status row fields equal the frozen schema", run: rowProblems },
  { name: "status-context-split: the status groups equal the frozen schema", run: groupProblems },
  { name: "status-context-split: the context pack holds the default limit of 4,000 characters", run: () => (PACK_MAX_CHARS === PACK_DEFAULT ? [] : [`the pack limit is ${PACK_MAX_CHARS} and the default is ${PACK_DEFAULT}`]) },
];
