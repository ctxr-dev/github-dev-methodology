import { join, relative } from "node:path";
import { crashedFiles } from "./junit.mjs";

const firstLine = (text) => String(text).trim().split("\n")[0] || "no output";
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
const broken = (reason) => ({ status: "broken", by: "", reason });

const STDERR_TAIL_LINES = 20;

const orNone = (value) => value ?? "none";

function childEnd(run, dir, files) {
  const ended = run.cases.filter((item) => item.fileLevel && item.failed && files.includes(item.file) && item.ended)
    .map((item) => `${relative(dir, item.file)} exit code ${orNone(item.ended.exitCode)}, signal ${orNone(item.ended.signal)}`);
  const lines = String(run.stderr ?? "").trim().split("\n").filter((line) => line !== "").slice(-STDERR_TAIL_LINES);
  return `child ended: ${ended.length === 0 ? "unknown" : ended.join("; ")}; runner exit code ${orNone(run.status)}, signal ${orNone(run.signal)}; stderr: ${lines.length === 0 ? "empty" : lines.join(" | ")}`;
}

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

const judgesDefect = (state, item) => item.assertion || (state.entry.timeout === true && item.timeout);

function killOf(states) {
  for (const state of states) {
    const item = state.failing.find((failing) => judgesDefect(state, failing));
    if (item !== undefined) return { status: "killed", by: `${state.entry.file}: ${item.label}`, reason: "" };
  }
  return null;
}

function erroredReason(states) {
  const state = states.find((entry) => entry.failing.length > 0);
  if (state === undefined) return null;
  const [item] = state.failing;
  return `the named test fails by an error, not by an assertion or a timeout that the row declares: ${state.entry.file}: ${item.label}: ${firstLine(item.message)}`;
}

export function verdictOf(row, run, dir) {
  const early = runProblem(run);
  if (early !== null) return broken(early);
  const states = row.killedBy.map((entry) => stateOf(entry, run.cases, dir));
  const killed = killOf(states);
  if (killed !== null) return killed;
  const errored = erroredReason(states);
  if (errored !== null) return broken(errored);
  const files = states.map((state) => state.file);
  const crashed = crashedFiles(run.cases).filter((file) => files.includes(file));
  if (crashed.length > 0) return broken(`no test judged the defect; only crashed: ${crashed.map((file) => relative(dir, file)).join(", ")} (${childEnd(run, dir, crashed)})`);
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
