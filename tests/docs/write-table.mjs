import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { README, readText } from "./lib/files.mjs";
import { pageRules } from "./lib/readme.mjs";
import { replaceTable } from "./lib/table-write.mjs";
import { writesTable } from "./lib/writes.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const USAGE = "usage: node tests/docs/write-table.mjs [--write]\n";
const flags = process.argv.slice(2);

if (flags.some((flag) => flag !== "--write")) {
  process.stderr.write(USAGE);
  process.exit(64);
}

const table = writesTable();
if (flags.includes("--write")) {
  const heading = pageRules(ROOT).readme.tableHeading;
  const current = readText(ROOT, README);
  const next = replaceTable(current, heading, table);
  if (next === current) process.stdout.write("README.md already carries the table\n");
  else {
    writeFileSync(join(ROOT, README), next);
    process.stdout.write("README.md: the table is rewritten\n");
  }
} else {
  process.stdout.write(`${table.join("\n")}\n`);
}
