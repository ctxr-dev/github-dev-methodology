import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { EXIT, EXPECTED_SCENARIOS, completenessProblems, listScenarios, main, parseArgs } from "../../e2e/run.mjs";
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

function runner(dir, args = [], env = {}) {
  const base = Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== "NODE_OPTIONS"));
  const result = spawnSync(process.execPath, [RUNNER, "--dir", dir, ...args], { cwd: join(dir, ".."), env: { ...base, ...env }, encoding: "utf8" });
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
  const result = runner(dir);
  assert.equal(result.status, EXIT.failed, result.stdout + result.stderr);
  assert.match(result.stdout, /a scenario that fails/);
});

test("scenarios that all pass end with exit 0", (t) => {
  const result = runner(scenarioDir(t, { "01-pass.scenario.mjs": PASSING }));
  assert.equal(result.status, EXIT.ok, result.stdout + result.stderr);
  assert.match(result.stdout, /running 1 scenario file/);
});

test("a folder with no scenario fails, because a pass that checked nothing is no pass", (t) => {
  const result = runner(scenarioDir(t, { "notes.md": "x" }));
  assert.equal(result.status, EXIT.failed);
  assert.match(result.stderr, /holds no scenario/);
});

test("--only names a scenario that has no file", (t) => {
  const result = runner(scenarioDir(t, { "01-pass.scenario.mjs": PASSING }), ["--only", "7"]);
  assert.equal(result.status, EXIT.failed);
  assert.match(result.stderr, /--only names a scenario that has no file: 7/);
});

test("under the gate the junit report counts each scenario test, and a failure shows in it", (t) => {
  const dir = scenarioDir(t, { "01-pass.scenario.mjs": PASSING, "02-fail.scenario.mjs": FAILING });
  const report = join(dir, "..", "report.xml");
  const result = runner(dir, [], { NODE_OPTIONS: `--test-reporter=junit --test-reporter-destination=${report}` });
  assert.equal(result.status, EXIT.failed);
  assert.deepEqual(countJunit(readFileSync(report, "utf8")), { total: 2, failed: 1, skipped: 0 });
});

function twoFolders(t, { scenarios = everyNumber().map(({ name }) => name), contribute = ["01-first.scenario.mjs"] } = {}) {
  const root = tmpDir(t, "e2e-folders-");
  const folders = { scenarios: join(root, "scenarios"), contribute: join(root, "contribute") };
  for (const [key, names] of [["scenarios", scenarios], ["contribute", contribute]]) {
    if (names === null) continue;
    mkdirSync(folders[key]);
    for (const name of names) writeFileSync(join(folders[key], name), PASSING);
  }
  return folders;
}

function dryRun(folders, argv = []) {
  const seen = [];
  const lines = { out: "", err: "" };
  const spawn = (_node, args) => {
    seen.push(args.filter((arg) => arg.endsWith(".scenario.mjs")));
    return { status: 0 };
  };
  const status = main(argv, { folders, spawn, out: (text) => { lines.out += text; }, err: (text) => { lines.err += text; } });
  return { status, seen, ...lines };
}

test("with no argument the runner runs the 15 scenarios and the contribute scenarios in one run", (t) => {
  const folders = twoFolders(t, { contribute: ["01-first.scenario.mjs", "05-fifth.scenario.mjs"] });
  const result = dryRun(folders);
  assert.equal(result.status, EXIT.ok, result.err);
  assert.match(result.out, /running 17 scenario files/);
  assert.deepEqual(result.seen[0].filter((path) => dirname(path) === folders.contribute).map((path) => basename(path)), ["01-first.scenario.mjs", "05-fifth.scenario.mjs"]);
  assert.equal(result.seen[0].length, 17);
});

test("with no argument a missing or empty contribute folder fails the runner before any test starts", (t) => {
  for (const contribute of [null, [], ["notes.md"]]) {
    const result = dryRun(twoFolders(t, { contribute }));
    assert.equal(result.status, EXIT.failed, String(contribute));
    assert.match(result.err, /contribute holds no scenario/);
    assert.deepEqual(result.seen, []);
  }
});

test("with no argument a missing or incomplete scenarios folder still fails the runner", (t) => {
  const missing = dryRun(twoFolders(t, { scenarios: null }));
  assert.equal(missing.status, EXIT.failed);
  assert.match(missing.err, /scenario 1 has no file/);
  const short = dryRun(twoFolders(t, { scenarios: everyNumber().slice(1).map(({ name }) => name) }));
  assert.equal(short.status, EXIT.failed);
  assert.match(short.err, /scenario 1 has no file/);
  assert.deepEqual([missing.seen, short.seen], [[], []]);
});

test("--dir and --only keep running only the folder they name", (t) => {
  const folders = twoFolders(t, { contribute: null });
  const only = dryRun(folders, ["--only", "3"]);
  assert.equal(only.status, EXIT.ok, only.err);
  assert.equal(only.seen[0].length, 1);
  const dir = dryRun(folders, ["--dir", folders.scenarios]);
  assert.equal(dir.status, EXIT.ok, dir.err);
  assert.equal(dir.seen[0].length, 15);
});
