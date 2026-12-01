import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { availableParallelism, constants } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runCleanups } from "./lib/cleanup.mjs";
import { parseArgs, selectRows } from "./lib/cli.mjs";
import { runMutants } from "./lib/execute.mjs";
import { countsOf, exitCodeOf, formatReport, jsonReport } from "./lib/report.mjs";
import { loadTable, mutantCount } from "./lib/table.mjs";

export const EXIT = Object.freeze({ ok: 0, failed: 1, usage: 64 });
const USAGE = "usage: node tests/mutation/run.mjs [--list] [--only <id,id>] [--jobs <n>] [--timeout <seconds>] [--root <dir>] [--table <dir>] [--json <file>]\n";
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(HERE, "..", "..");
const TABLE_DIR = join(HERE, "table");
const DEFAULT_TIMEOUT_SECONDS = 180;
const DEFAULT_JOBS = Math.max(1, Math.min(4, availableParallelism() - 1));

const widest = (values) => Math.max(0, ...values.map((value) => value.length));
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

function listLines(rows) {
  const widths = [widest(rows.map((row) => row.id)), widest(rows.map((row) => row.mutant)), widest(rows.map((row) => row.family))];
  const lines = rows.map((row) => [row.id.padEnd(widths[0]), row.mutant.padEnd(widths[1]), row.family.padEnd(widths[2]), row.defect].join("  "));
  return [...lines, `${plural(rows.length, "row")}, ${plural(mutantCount(rows), "plan mutant")}`].map((line) => `${line}\n`).join("");
}

function writeReport(path, report) {
  if (path !== null) writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`);
}

export async function main(argv, io) {
  const options = parseArgs(argv);
  if (options === null) {
    io.err(USAGE);
    return EXIT.usage;
  }
  const reportPath = options.json ?? io.env.GATE_REPORT ?? null;
  const loaded = await loadTable(options.table ?? TABLE_DIR);
  if (loaded.problems.length > 0) {
    for (const problem of loaded.problems) io.err(`${problem}\n`);
    writeReport(reportPath, { ...jsonReport([]), failed: loaded.problems.length, problems: loaded.problems });
    return EXIT.failed;
  }
  const { rows, unknown } = selectRows(loaded.rows, options.only);
  if (unknown.length > 0) {
    io.err(`no mutant has the id ${unknown.join(", ")}\n`);
    return EXIT.usage;
  }
  if (options.list) {
    io.out(listLines(rows));
    return EXIT.ok;
  }
  const results = await runMutants({ root: options.root ?? REPO_ROOT, rows, jobs: options.jobs ?? DEFAULT_JOBS, timeoutMs: (options.timeout ?? DEFAULT_TIMEOUT_SECONDS) * 1000, env: io.env });
  io.out(formatReport(results));
  writeReport(reportPath, jsonReport(results));
  return exitCodeOf(results);
}

const invokedDirectly = process.argv[1] !== undefined && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;

if (invokedDirectly) {
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => {
      runCleanups();
      process.exit(128 + constants.signals[signal]);
    });
  }
  process.exitCode = await main(process.argv.slice(2), { env: process.env, out: (text) => process.stdout.write(text), err: (text) => process.stderr.write(text) });
}
