import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { runMutants } from "./lib/execute.mjs";
import { readText, tmpDir, writeTree } from "./helpers.mjs";

const GUARD = 'export const allows = (n) => n < 10;\nexport const label = (n) => (n < 0 ? "negative" : "ok");\n';
const GUARD_TEST = [
  'import assert from "node:assert/strict";',
  'import { test } from "node:test";',
  'import { allows, label } from "../src/guard.mjs";',
  'test("the guard refuses ten", () => assert.equal(allows(10), false));',
  'test("the guard allows nine", () => assert.equal(allows(9), true));',
  'test("labels a negative number", () => assert.equal(label(-5), "negative"));',
  'test("labels zero as ok", () => assert.equal(label(0), "ok"));',
  "",
].join("\n");
const RED_TEST = 'import assert from "node:assert/strict";\nimport { test } from "node:test";\ntest("already red", () => assert.equal(1, 2));\n';
const PROJECT = { "package.json": '{"name":"seeded","type":"module"}\n', "src/guard.mjs": GUARD, "tests/guard.test.mjs": GUARD_TEST, "tests/red.test.mjs": RED_TEST };

const REFUSES_TEN = { file: "tests/guard.test.mjs", test: "refuses ten" };
const LABELS_NEGATIVE = { file: "tests/guard.test.mjs", test: "labels a negative number" };
const guardEdit = (find, replace) => [{ file: "src/guard.mjs", find, replace }];
const row = (id, killedBy, edits) => ({ id, mutant: "M1", defect: `the defect of ${id}`, family: "seeded", killedBy: [killedBy], edits });

const ROWS = [
  row("boundary-flipped", REFUSES_TEN, guardEdit("n < 10", "n <= 10")),
  row("label-threshold-moved", LABELS_NEGATIVE, guardEdit("n < 0", "n < -1")),
  row("syntax-broken", REFUSES_TEN, guardEdit("n < 10", "n <")),
  row("find-text-absent", REFUSES_TEN, guardEdit("n < 99", "n < 98")),
  row("test-red-before", { file: "tests/red.test.mjs", test: "already red" }, guardEdit("n < 10", "n <= 10")),
  row("test-file-missing", { file: "tests/gone.test.mjs", test: "x" }, guardEdit("n < 10", "n <= 10")),
  row("guard-hangs", REFUSES_TEN, guardEdit("(n) => n < 10;", "(n) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0); return true; };")),
];
const HANGING_ROW = ROWS.at(-1);
const FINISHING_ROWS = ROWS.slice(0, -1);
const HANG_TIMEOUT_MS = 15000;
const FINISH_TIMEOUT_MS = 60000;

const byId = (results) => Object.fromEntries(results.map((result) => [result.id, result]));

test("a seeded defect is killed by its named test, a defect no test fails survives, and every other row is broken for its own reason", async (t) => {
  const root = writeTree(tmpDir(t), PROJECT);
  const isolated = tmpDir(t);
  const before = process.env.TMPDIR;
  process.env.TMPDIR = isolated;
  t.after(() => {
    process.env.TMPDIR = before;
  });
  const finished = await runMutants({ root, rows: FINISHING_ROWS, jobs: 3, timeoutMs: FINISH_TIMEOUT_MS });
  const hung = await runMutants({ root, rows: [HANGING_ROW], jobs: 1, timeoutMs: HANG_TIMEOUT_MS });
  const results = [...finished, ...hung];
  assert.deepEqual(results.map((result) => result.id), ROWS.map((entry) => entry.id));
  const found = byId(results);
  assert.deepEqual([found["boundary-flipped"].status, found["boundary-flipped"].by], ["killed", "tests/guard.test.mjs: the guard refuses ten"]);
  assert.equal(found["label-threshold-moved"].status, "survived");
  assert.match(found["label-threshold-moved"].reason, /"labels a negative number" ran in 1 test and none failed/);
  assert.equal(found["syntax-broken"].status, "broken");
  assert.match(found["syntax-broken"].reason, /src\/guard\.mjs no longer parses/);
  assert.equal(found["find-text-absent"].status, "broken");
  assert.match(found["find-text-absent"].reason, /occurs 0 times/);
  assert.equal(found["test-red-before"].status, "broken");
  assert.match(found["test-red-before"].reason, /already fails on the untouched tree/);
  assert.equal(found["test-file-missing"].status, "broken");
  assert.match(found["test-file-missing"].reason, /tests\/gone\.test\.mjs does not exist/);
  assert.equal(found["guard-hangs"].status, "broken");
  assert.match(found["guard-hangs"].reason, /timed out/);
  assert.equal(readText(root, "src/guard.mjs"), GUARD);
  assert.deepEqual(readdirSync(isolated).filter((name) => /^mutation-(?:snapshot|branch|report)-/.test(name)), []);
  assert.equal(readFileSync(join(root, "tests/guard.test.mjs"), "utf8"), GUARD_TEST);
});

test("the rows give the same verdicts with one job as with several", async (t) => {
  const root = writeTree(tmpDir(t), PROJECT);
  const subset = ROWS.slice(0, 2);
  const one = await runMutants({ root, rows: subset, jobs: 1, timeoutMs: 60000 });
  const many = await runMutants({ root, rows: subset, jobs: 4, timeoutMs: 60000 });
  assert.deepEqual(one, many);
});

test("a run with no row runs nothing and returns nothing", async (t) => {
  assert.deepEqual(await runMutants({ root: writeTree(tmpDir(t), PROJECT), rows: [], timeoutMs: 60000 }), []);
});

test("a defect that two named tests could kill is killed when either of them fails", async (t) => {
  const root = writeTree(tmpDir(t), PROJECT);
  const both = { ...row("two-killers", REFUSES_TEN, guardEdit("n < 10", "n <= 10")), killedBy: [LABELS_NEGATIVE, REFUSES_TEN] };
  const [result] = await runMutants({ root, rows: [both], timeoutMs: 60000 });
  assert.equal(result.status, "killed");
  assert.equal(result.by, "tests/guard.test.mjs: the guard refuses ten");
});
