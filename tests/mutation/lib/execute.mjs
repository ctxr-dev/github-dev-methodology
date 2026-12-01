import { applyEdits } from "./edits.mjs";
import { runTests } from "./run-tests.mjs";
import { branchTree, snapshotTree } from "./sandbox.mjs";
import { syntaxProblems } from "./syntax.mjs";
import { fileProblems } from "./table.mjs";
import { pristineProblems, verdictOf } from "./verdict.mjs";

const PRISTINE_TIME_FACTOR = 3;
const NO_RUN = Object.freeze({ status: 0, signal: null, timedOut: false, hasReport: true, cases: [], output: "" });

const filesOf = (rows) => [...new Set(rows.flatMap((row) => row.killedBy.map((entry) => entry.file)))].sort();
const broken = (reason) => ({ status: "broken", by: "", reason });
const resultOf = (row, verdict) => ({ id: row.id, mutant: row.mutant, family: row.family ?? "", ...verdict });

async function mapPool(items, limit, work) {
  const results = new Array(items.length);
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await work(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return results;
}

async function judge(row, snapshotDir, { env, timeoutMs }) {
  const branch = branchTree(snapshotDir);
  try {
    const applied = applyEdits(branch.dir, row.edits);
    if (applied.problems.length > 0) return broken(applied.problems.join("; "));
    const unparsable = syntaxProblems(branch.dir, applied.touched);
    if (unparsable.length > 0) return broken(unparsable.join("; "));
    const run = await runTests({ dir: branch.dir, files: filesOf([row]), env, timeoutMs });
    return verdictOf(row, run, branch.dir);
  } finally {
    branch.cleanup();
  }
}

async function untouchedProblems(rows, snapshotDir, { env, timeoutMs }) {
  if (rows.length === 0) return new Map();
  const control = branchTree(snapshotDir);
  try {
    const run = await runTests({ dir: control.dir, files: filesOf(rows), env, timeoutMs: timeoutMs * PRISTINE_TIME_FACTOR });
    return pristineProblems(rows, run, control.dir);
  } finally {
    control.cleanup();
  }
}

export async function runMutants({ root, rows, jobs = 4, timeoutMs = 180000, env = process.env, onResult = () => {} }) {
  if (rows.length === 0) return [];
  const snapshot = snapshotTree(root);
  try {
    const options = { env, timeoutMs };
    const missing = new Map(rows.map((row) => [row.id, fileProblems(row, snapshot.dir)]).filter(([, problems]) => problems.length > 0));
    const untouched = await untouchedProblems(rows.filter((row) => !missing.has(row.id)), snapshot.dir, options);
    return await mapPool(rows, jobs, async (row) => {
      const early = missing.has(row.id) ? missing.get(row.id).join("; ") : untouched.get(row.id);
      const result = resultOf(row, early === undefined ? await judge(row, snapshot.dir, options) : broken(early));
      onResult(result);
      return result;
    });
  } finally {
    snapshot.cleanup();
  }
}
