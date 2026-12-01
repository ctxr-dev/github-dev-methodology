import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const SKILL = "plugins/calmer/skills/calmer";
const TABLE = `${SKILL}/scripts/providers/github/guard/operations.json`;
const MAPPING = `${SKILL}/scripts/providers/github/mapping.json`;
const DUMP = "tests/fixtures/change-host/dump";
const TOOL = "tests/tools/classify-operations.mjs";

const readText = (root, path) => readFileSync(join(root, path), "utf8");
const readJson = (root, path) => JSON.parse(readText(root, path));
const sorted = (values) => [...values].sort();

export async function tableProblems(root) {
  const tool = await import(pathToFileURL(join(root, TOOL)).href);
  const { text, problems } = tool.regenerate({ root });
  if (problems.length > 0) return problems;
  return readText(root, TABLE) === text ? [] : [`${TABLE} is stale: run node ${TOOL} write`];
}

export function mappingProblems(root) {
  const fetched = readJson(root, `${DUMP}/enums.json`).enums;
  const groups = readJson(root, MAPPING).enums;
  const problems = [];
  const covered = new Set();
  for (const [group, entry] of Object.entries(groups)) {
    const name = group.split("/")[0];
    covered.add(name);
    if (!Object.hasOwn(fetched, name)) {
      problems.push(`${MAPPING} maps ${group}, which is not an enum of the schema dump`);
      continue;
    }
    const mapped = Object.keys(entry.values);
    for (const value of fetched[name].filter((item) => !mapped.includes(item))) problems.push(`${MAPPING} does not map ${name} ${value}`);
    for (const value of mapped.filter((item) => !fetched[name].includes(item))) problems.push(`${MAPPING} maps ${name} ${value}, which the schema dump does not hold`);
  }
  for (const name of sorted(Object.keys(fetched)).filter((item) => !covered.has(item))) problems.push(`${MAPPING} has no group for the enum ${name}`);
  return problems;
}

export const checks = Object.freeze([
  { name: "change-host operation table is current", run: tableProblems },
  { name: "change-host mapping covers the schema enums", run: async (root) => mappingProblems(root) },
]);
