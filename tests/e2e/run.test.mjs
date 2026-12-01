import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { EXIT, EXPECTED_SCENARIOS, SCENARIO_DIR, completenessProblems, listScenarios, main, parseArgs } from "../../e2e/run.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { countJunit } from "../tools/gate/steps.mjs";

const RUNNER = new URL("../../e2e/run.mjs", import.meta.url).pathname;
const PASSING = 'import { test } from "node:test";\ntest("a scenario that passes", () => {});\n';
const FAILING = 'import assert from "node:assert/strict";\nimport { test } from "node:test";\ntest("a scenario that fails", () => assert.equal(1, 2));\n';

const numbered = (...numbers) => numbers.map((number) => ({ number, name: `${String(number).padStart(2, "0")}-x.scenario.mjs` }));
const everyNumber = () => numbered(...Array.from({ length: EXPECTED_SCENARIOS }, (_, index) => index + 1));

function scenarioDir(t, files) {
  const dir = tmpDir(t, "e2e-runner-");
  mkdirSync(join(dir, "scenarios"));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, "scenarios", name), text);
  return join(dir, "scenarios");
}

function runner(args, env = {}) {
  const base = Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== "NODE_TEST_CONTEXT" && key !== "NODE_OPTIONS"));
  const result = spawnSync(process.execPath, [RUNNER, ...args], { env: { ...base, ...env }, encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

test("a missing, repeated or out-of-range scenario number is a problem", () => {
  assert.deepEqual(completenessProblems(everyNumber()), []);
  assert.deepEqual(completenessProblems(everyNumber().filter(({ number }) => number !== 4)), ["scenario 4 has no file"]);
  assert.deepEqual(completenessProblems([...everyNumber(), { number: 4, name: "04-y.scenario.mjs" }]), ["scenario 4 has 2 files: 04-x.scenario.mjs, 04-y.scenario.mjs"]);
  assert.deepEqual(completenessProblems([...everyNumber(), { number: 16, name: "16-z.scenario.mjs" }]), ["16-z.scenario.mjs is not numbered 1 to 15"]);
});

test("only files named NN-name.scenario.mjs are scenarios, in number order", (t) => {
  const dir = scenarioDir(t, { "10-b.scenario.mjs": PASSING, "02-a.scenario.mjs": PASSING, "notes.md": "x", "3-short.scenario.mjs": PASSING, "04-c.test.mjs": PASSING });
  assert.deepEqual(listScenarios(dir).map(({ number }) => number), [2, 10]);
  assert.deepEqual(listScenarios(join(dir, "missing")), []);
});

test("arguments: a folder and a list of numbers, nothing else", () => {
  assert.deepEqual(parseArgs([]), { dir: null, only: null });
  assert.deepEqual(parseArgs(["--only", "3,5"]), { dir: null, only: [3, 5] });
  assert.equal(parseArgs(["--only", "x"]), null);
  assert.equal(parseArgs(["--dir"]), null);
  assert.equal(parseArgs(["--bogus", "1"]), null);
  assert.equal(main(["--bogus"], { err: () => {} }), EXIT.usage);
});

test("a failing scenario fails the runner and the passing one beside it does not hide it", (t) => {
  const dir = scenarioDir(t, { "01-pass.scenario.mjs": PASSING, "02-fail.scenario.mjs": FAILING });
  const result = runner(["--dir", dir]);
  assert.equal(result.status, EXIT.failed, result.stdout + result.stderr);
  assert.match(result.stdout, /a scenario that fails/);
});

test("scenarios that all pass end with exit 0", (t) => {
  const result = runner(["--dir", scenarioDir(t, { "01-pass.scenario.mjs": PASSING })]);
  assert.equal(result.status, EXIT.ok, result.stdout + result.stderr);
  assert.match(result.stdout, /running 1 scenario file/);
});

test("a folder with no scenario fails, because a pass that checked nothing is no pass", (t) => {
  const result = runner(["--dir", scenarioDir(t, { "notes.md": "x" })]);
  assert.equal(result.status, EXIT.failed);
  assert.match(result.stderr, /holds no scenario/);
});

test("--only names a scenario that has no file", (t) => {
  const result = runner(["--dir", scenarioDir(t, { "01-pass.scenario.mjs": PASSING }), "--only", "7"]);
  assert.equal(result.status, EXIT.failed);
  assert.match(result.stderr, /--only names a scenario that has no file: 7/);
});

test("under the gate the junit report counts each scenario test, and a failure shows in it", (t) => {
  const dir = scenarioDir(t, { "01-pass.scenario.mjs": PASSING, "02-fail.scenario.mjs": FAILING });
  const report = join(dir, "..", "report.xml");
  const options = `--test-reporter=junit --test-reporter-destination=${report}`;
  const result = runner(["--dir", dir], { NODE_OPTIONS: options });
  assert.equal(result.status, EXIT.failed);
  assert.deepEqual(countJunit(readFileSync(report, "utf8")), { total: 2, failed: 1, skipped: 0 });
});
