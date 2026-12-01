import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { README, readText } from "./lib/files.mjs";
import { pageRules, tableProblems } from "./lib/readme.mjs";
import { replaceTable } from "./lib/table-write.mjs";
import { writesTable } from "./lib/writes.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const readme = readText(ROOT, README);
const rules = pageRules(ROOT);
const HEADING = rules.readme.tableHeading;

const stale = readme.replace("| The sentinel, `~/.calmer.configured` |", "| The sentinel |");

test("the generator leaves the README as it is when the table is current", () => {
  assert.equal(replaceTable(readme, HEADING, writesTable()), readme);
});

test("the generator turns a stale table into the one that the docs guard accepts", () => {
  assert.notEqual(stale, readme);
  assert.notEqual(tableProblems(stale, rules), []);
  const fixed = replaceTable(stale, HEADING, writesTable());
  assert.deepEqual(tableProblems(fixed, rules), []);
  assert.equal(fixed, readme);
});

test("the generator changes only the table and names a README without the section", () => {
  const wrapped = `before\n\n## ${HEADING}\n\nintro\n\n| a |\n|---|\n| b |\n\nafter\n`;
  const result = replaceTable(wrapped, HEADING, ["| x |", "|---|"]);
  assert.equal(result, `before\n\n## ${HEADING}\n\nintro\n\n| x |\n|---|\n\nafter\n`);
  assert.throws(() => replaceTable("no section here\n", HEADING, ["| x |"]), new RegExp(`no section "${HEADING}"`));
  assert.throws(() => replaceTable(`## ${HEADING}\n\nno table\n`, HEADING, ["| x |"]), /holds no table/);
});
