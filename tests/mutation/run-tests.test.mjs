import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { runTests } from "./lib/run-tests.mjs";
import { tmpDir, writeTree } from "./helpers.mjs";

const PASSING = 'import { test } from "node:test";\ntest("passes", () => {});\ntest("also passes", () => {});\n';
const FAILING = 'import { test } from "node:test";\nimport assert from "node:assert/strict";\ntest("fails", () => assert.equal(1, 2));\ntest("passes", () => {});\n';
const CRASHING = 'throw new Error("load boom");\n';

test("the junit report of the files is read: passes, a failing test and a file that crashed", async (t) => {
  const dir = writeTree(tmpDir(t), { "a.test.mjs": PASSING, "b.test.mjs": FAILING, "c.test.mjs": CRASHING });
  const run = await runTests({ dir, files: ["a.test.mjs", "b.test.mjs", "c.test.mjs"], env: { PATH: process.env.PATH }, timeoutMs: 60000 });
  assert.equal(run.timedOut, false);
  assert.equal(run.hasReport, true);
  assert.notEqual(run.status, 0);
  const labels = (file) => run.cases.filter((item) => item.file === join(dir, file) && !item.fileLevel).map((item) => `${item.label}:${item.failed}`);
  assert.deepEqual(labels("a.test.mjs"), ["passes:false", "also passes:false"]);
  assert.deepEqual(labels("b.test.mjs"), ["fails:true", "passes:false"]);
  assert.deepEqual(run.cases.filter((item) => item.fileLevel && item.failed).map((item) => item.file), [join(dir, "c.test.mjs")]);
});

test("a clean run exits 0, and the report path, the test context and the real home never reach the child", async (t) => {
  const probe = [
    'import { test } from "node:test";',
    'import assert from "node:assert/strict";',
    'import { existsSync } from "node:fs";',
    'test("the child sees none of the parent test variables and a home that exists and is not the real one", () => {',
    '  assert.equal(process.env.GATE_REPORT, undefined);',
    '  assert.equal(process.env.GIT_DIR, undefined);',
    '  assert.equal(process.env.NODE_TEST_CONTEXT === undefined || process.env.NODE_TEST_CONTEXT === "child-v8", true);',
    '  assert.notEqual(process.env.HOME, process.env.REAL_HOME);',
    '  assert.equal(existsSync(process.env.HOME), true);',
    "});",
    "",
  ].join("\n");
  const dir = writeTree(tmpDir(t), { "probe.test.mjs": probe });
  const env = { PATH: process.env.PATH, GATE_REPORT: "/somewhere/report.json", GIT_DIR: "/x", NODE_TEST_CONTEXT: "child-v8", REAL_HOME: process.env.HOME ?? "/real" };
  const run = await runTests({ dir, files: ["probe.test.mjs"], env, timeoutMs: 60000 });
  assert.equal(run.status, 0, run.output);
  assert.equal(run.cases.length, 1);
  assert.equal(run.cases[0].failed, false);
});

const HANG = [
  'import { writeFileSync } from "node:fs";',
  'import { spawn } from "node:child_process";',
  'import { test } from "node:test";',
  'test("hangs", async () => {',
  '  const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });',
  '  writeFileSync("pids.txt", `${process.pid} ${child.pid}`);',
  "  await new Promise(() => {});",
  "});",
  "",
].join("\n");
const START_SLACK_FACTOR = 7;
const TIMEOUTS_MS = [2500, 5000, 10000, 20000];

async function runUntilTheHangStarts(t) {
  let last = null;
  for (const timeoutMs of TIMEOUTS_MS) {
    const dir = writeTree(tmpDir(t), { "hang.test.mjs": HANG });
    const started = Date.now();
    const run = await runTests({ dir, files: ["hang.test.mjs"], env: { PATH: process.env.PATH }, timeoutMs });
    assert.ok(Date.now() - started < 2 * timeoutMs + START_SLACK_FACTOR * timeoutMs, "the run hung far past its timeout");
    last = { dir, run };
    if (existsSync(join(dir, "pids.txt"))) break;
  }
  return last;
}

test("a run that does not finish in time is stopped with its whole process group and reports a timeout", async (t) => {
  const { dir, run } = await runUntilTheHangStarts(t);
  assert.equal(run.timedOut, true);
  assert.equal(existsSync(join(dir, "pids.txt")), true, "the hanging test did not start in any attempt");
  for (const pid of readFileSync(join(dir, "pids.txt"), "utf8").split(" ").map(Number)) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.throws(() => process.kill(pid, 0), (error) => error.code === "ESRCH", `process ${pid} is gone`);
  }
});

test("a missing test file is a run with no report cases and the output says why", async (t) => {
  const dir = writeTree(tmpDir(t), { "a.test.mjs": PASSING });
  const run = await runTests({ dir, files: ["gone.test.mjs"], env: { PATH: process.env.PATH }, timeoutMs: 60000 });
  assert.notEqual(run.status, 0);
  assert.equal(run.cases.some((item) => !item.failed), false);
  assert.match(run.output, /gone\.test\.mjs/);
});

const KINDS = [
  'import { test } from "node:test";',
  'import assert from "node:assert/strict";',
  'test("asserts", () => assert.equal(1, 2));',
  'test("reads an undeclared name", () => { void UNDECLARED; });',
  'test("throws a string", () => { throw "plain"; });',
  'test("times out", { timeout: 40 }, () => new Promise(() => {}));',
  'test("passes", () => {});',
  "",
].join("\n");

test("the report tells an assertion failure from another error and from a test timeout, as the node test runner prints them", async (t) => {
  const dir = writeTree(tmpDir(t), { "kinds.test.mjs": KINDS });
  const run = await runTests({ dir, files: ["kinds.test.mjs"], env: { PATH: process.env.PATH }, timeoutMs: 60000 });
  const kind = (item) => (item.assertion ? "assertion" : item.timeout ? "timeout" : "other");
  const found = Object.fromEntries(run.cases.filter((item) => !item.fileLevel).map((item) => [item.label, `${item.failed ? "fails" : "passes"} ${kind(item)}`]));
  assert.deepEqual(found, {
    asserts: "fails assertion",
    "reads an undeclared name": "fails other",
    "throws a string": "fails other",
    "times out": "fails timeout",
    passes: "passes other",
  });
});

test("a test file child that an outside kill ends is told from a crash by its signal, and its stderr is kept apart from its stdout", async (t) => {
  const killed = 'process.stderr.write("marker on stderr\\n");\nconsole.log("marker on stdout");\nprocess.kill(process.pid, "SIGKILL");\n';
  const thrown = 'throw new Error("load boom");\n';
  const dir = writeTree(tmpDir(t), { "killed.test.mjs": killed, "thrown.test.mjs": thrown });
  const run = await runTests({ dir, files: ["killed.test.mjs", "thrown.test.mjs"], env: { PATH: process.env.PATH }, timeoutMs: 60000 });
  const endOf = (file) => run.cases.find((item) => item.file === join(dir, file) && item.fileLevel).ended;
  assert.deepEqual(endOf("killed.test.mjs"), { exitCode: null, signal: "SIGKILL" });
  assert.deepEqual(endOf("thrown.test.mjs"), { exitCode: 1, signal: null });
  assert.match(run.stderr, /marker on stderr/);
  assert.doesNotMatch(run.stderr, /marker on stdout/);
});
