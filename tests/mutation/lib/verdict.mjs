import { join, relative } from "node:path";
import { crashedFiles } from "./junit.mjs";

const firstLine = (text) => String(text).trim().split("\n")[0] || "no output";
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const broken = (reason) => ({ status: "broken", by: "", reason });

function stateOf(entry, cases, dir) {
  const file = join(dir, entry.file);
  const named = cases.filter((item) => item.file === file && !item.fileLevel && item.label.includes(entry.test));
  return { entry, file, failing: named.filter((item) => item.failed), executed: named.filter((item) => !item.skipped) };
}

function runProblem(run, suffix = "") {
  if (run.timedOut) return `timed out${suffix}`;
  if (!run.hasReport) return `wrote no report${suffix === "" ? `: ${firstLine(run.output)}` : suffix}`;
  return null;
}

const missingTest = ({ entry }, suffix = "") => `no test of ${entry.file} has "${entry.test}" in its name${suffix}`;

export function verdictOf(row, run, dir) {
  const early = runProblem(run);
  if (early !== null) return broken(early);
  const states = row.killedBy.map((entry) => stateOf(entry, run.cases, dir));
  const killer = states.find((state) => state.failing.length > 0);
  if (killer !== undefined) return { status: "killed", by: `${killer.entry.file}: ${killer.failing[0].label}`, reason: "" };
  const files = states.map((state) => state.file);
  const crashed = crashedFiles(run.cases).filter((file) => files.includes(file));
  if (crashed.length > 0) return broken(`no test judged the defect; only crashed: ${crashed.map((file) => relative(dir, file)).join(", ")}`);
  const absent = states.find((state) => state.executed.length === 0);
  if (absent !== undefined) return broken(missingTest(absent));
  const other = run.cases.find((item) => item.failed && !item.fileLevel && files.includes(item.file));
  if (other !== undefined) return broken(`the named test passes and another test fails: ${relative(dir, other.file)}: ${other.label}`);
  if (run.status !== 0 && !run.cases.some((item) => item.failed)) return broken(`exit status ${run.status} with no failing test`);
  const ran = states.map((state) => `${state.entry.file}: "${state.entry.test}" ran in ${plural(state.executed.length, "test")} and none failed`);
  return { status: "survived", by: "", reason: ran.join("; ") };
}

function rowProblem(row, run, dir) {
  const crashed = crashedFiles(run.cases);
  for (const entry of row.killedBy) {
    const state = stateOf(entry, run.cases, dir);
    if (crashed.includes(state.file)) return `${entry.file} does not load on the untouched tree`;
    if (state.executed.length === 0 && state.failing.length === 0) return missingTest(state, " on the untouched tree");
    if (state.failing.length > 0) return `the named test "${entry.test}" already fails on the untouched tree: ${entry.file}`;
  }
  return null;
}

export function pristineProblems(rows, run, dir) {
  const problems = new Map();
  const whole = runProblem(run, " on the untouched tree");
  for (const row of rows) {
    const problem = whole ?? rowProblem(row, run, dir);
    if (problem !== null) problems.set(row.id, problem);
  }
  return problems;
}
