import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseArgs, selectRows } from "./lib/cli.mjs";
import { EXIT, main } from "./run.mjs";
import { tmpDir, writeTree } from "./helpers.mjs";

const RUN_FILE = fileURLToPath(new URL("./run.mjs", import.meta.url));
const GUARD = 'export const allows = (n) => n < 10;\nexport const label = (n) => (n < 0 ? "negative" : "ok");\n';
const GUARD_TEST = [
  'import assert from "node:assert/strict";',
  'import { test } from "node:test";',
  'import { allows, label } from "../src/guard.mjs";',
  'test("the guard refuses ten", () => assert.equal(allows(10), false));',
  'test("labels a negative number", () => assert.equal(label(-5), "negative"));',
  "",
].join("\n");

const rowSource = (id, mutant, test, find, replace) => `{ id: ${JSON.stringify(id)}, mutant: ${JSON.stringify(mutant)}, defect: "d", killedBy: [{ file: "tests/guard.test.mjs", test: ${JSON.stringify(test)} }], edits: [{ file: "src/guard.mjs", find: ${JSON.stringify(find)}, replace: ${JSON.stringify(replace)} }] }`;
const KILLED = rowSource("boundary-flipped", "M1", "refuses ten", "n < 10", "n <= 10");
const SURVIVOR = rowSource("label-moved", "M2", "labels a negative number", "n < 0", "n < -1");

function project(t, rows) {
  const root = writeTree(tmpDir(t), { "src/guard.mjs": GUARD, "tests/guard.test.mjs": GUARD_TEST, "package.json": '{"type":"module"}\n' });
  const table = writeTree(tmpDir(t), { "seeded.mjs": `export const rows = [${rows.join(",\n")}];\n` });
  return { root, table };
}

function buffer(env = {}) {
  const out = [];
  const err = [];
  return { io: { env: { PATH: process.env.PATH, ...env }, out: (text) => out.push(text), err: (text) => err.push(text) }, stdout: () => out.join(""), stderr: () => err.join("") };
}

test("the options are read in both forms and a wrong one gives no options", () => {
  assert.deepEqual(parseArgs(["--list"]), { list: true, only: null, jobs: null, timeout: null, root: null, table: null, json: null });
  assert.deepEqual(parseArgs(["--only", "M1,M2", "--jobs=3", "--timeout", "90", "--root", "/r", "--table=/t", "--json", "/j.json"]), { list: false, only: ["M1", "M2"], jobs: 3, timeout: 90, root: "/r", table: "/t", json: "/j.json" });
  for (const bad of [["--nope"], ["--only"], ["--jobs", "0"], ["--jobs", "x"], ["--jobs", "65"], ["--timeout", "0"], ["--timeout", "99999"], ["stray"], ["--list", "--only"], ["--only", ""]]) assert.equal(parseArgs(bad), null, JSON.stringify(bad));
});

test("rows are selected by plan id or row id, case does not matter, and an id that matches nothing is named", () => {
  const rows = [{ id: "a-one", mutant: "M1" }, { id: "a-two", mutant: "M1" }, { id: "b-one", mutant: "M20" }];
  assert.deepEqual(selectRows(rows, null), { rows, unknown: [] });
  assert.deepEqual(selectRows(rows, ["m1"]).rows.map((row) => row.id), ["a-one", "a-two"]);
  assert.deepEqual(selectRows(rows, ["B-ONE", "a-two"]).rows.map((row) => row.id), ["a-two", "b-one"]);
  assert.deepEqual(selectRows(rows, ["M2", "M20"]), { rows: [rows[2]], unknown: ["M2"] });
});

test("a run where every row is killed prints the report, writes the json counts and exits 0", async (t) => {
  const { root, table } = project(t, [KILLED]);
  const json = join(tmpDir(t), "report.json");
  const { io, stdout } = buffer();
  assert.equal(await main(["--root", root, "--table", table, "--json", json, "--jobs", "2"], io), EXIT.ok);
  assert.match(stdout(), /^mutation report: 1 row, 1 plan mutant\nkilled {4}boundary-flipped {2}M1 {2}tests\/guard\.test\.mjs: the guard refuses ten\n/);
  assert.match(stdout(), /OK: every mutant was killed by its named test\n$/);
  const report = JSON.parse(readFileSync(json, "utf8"));
  assert.deepEqual([report.total, report.failed, report.skipped, report.killed], [1, 0, 0, 1]);
});

test("a surviving mutant fails the step: exit 1, one survivor counted, and the gate's report path is used when --json is absent", async (t) => {
  const { root, table } = project(t, [KILLED, SURVIVOR]);
  const json = join(tmpDir(t), "gate.json");
  const { io, stdout } = buffer({ GATE_REPORT: json });
  assert.equal(await main(["--root", root, "--table", table], io), EXIT.failed);
  assert.match(stdout(), /SURVIVED {2}label-moved {7}M2 {2}tests\/guard\.test\.mjs: "labels a negative number" ran in 1 test and none failed\n/);
  assert.match(stdout(), /killed 1, survived 1, broken 0\nFAILED: 1 survived, 0 broken\n$/);
  const report = JSON.parse(readFileSync(json, "utf8"));
  assert.deepEqual([report.total, report.failed, report.survived], [2, 1, 1]);
});

test("--only runs the chosen rows alone, and an unknown id is a usage error that runs nothing", async (t) => {
  const { root, table } = project(t, [KILLED, SURVIVOR]);
  const chosen = buffer();
  assert.equal(await main(["--root", root, "--table", table, "--only", "m1"], chosen.io), EXIT.ok);
  assert.match(chosen.stdout(), /^mutation report: 1 row, 1 plan mutant\n/);
  const unknown = buffer();
  assert.equal(await main(["--root", root, "--table", table, "--only", "M9"], unknown.io), EXIT.usage);
  assert.match(unknown.stderr(), /no mutant has the id M9/);
  assert.equal(unknown.stdout(), "");
});

test("--list prints the rows and the count and runs no test", async (t) => {
  const { root, table } = project(t, [KILLED, SURVIVOR]);
  const { io, stdout } = buffer();
  assert.equal(await main(["--root", root, "--table", table, "--list"], io), EXIT.ok);
  assert.equal(stdout(), "boundary-flipped  M1  seeded  d\nlabel-moved       M2  seeded  d\n2 rows, 2 plan mutants\n");
});

test("a usage error prints the usage line and exits 64", async () => {
  const { io, stderr } = buffer();
  assert.equal(await main(["--nope"], io), EXIT.usage);
  assert.match(stderr(), /^usage: node tests\/mutation\/run\.mjs \[--list\]/);
});

test("a table with a problem and a table with no row both exit 1, name the problem and still write a report that fails the gate", async (t) => {
  const broken = project(t, [KILLED]);
  writeFileSync(join(broken.table, "wrong.mjs"), 'export const rows = [{ id: "x" }];\n');
  const json = join(tmpDir(t), "problem.json");
  const first = buffer();
  assert.equal(await main(["--root", broken.root, "--table", broken.table, "--json", json], first.io), EXIT.failed);
  assert.match(first.stderr(), /wrong\.mjs row x: /);
  assert.ok(JSON.parse(readFileSync(json, "utf8")).failed > 0);
  const empty = project(t, []);
  const second = buffer();
  assert.equal(await main(["--root", empty.root, "--table", empty.table, "--json", json], second.io), EXIT.failed);
  assert.match(second.stderr(), /the table holds no mutant/);
});

test("an interrupt stops the test processes, removes the work folders and exits 130", async (t) => {
  const hang = 'import { test } from "node:test";\ntest("hangs", async () => { await new Promise(() => {}); });\n';
  const root = writeTree(tmpDir(t), { "src/guard.mjs": GUARD, "tests/hang.test.mjs": hang, "package.json": '{"type":"module"}\n' });
  const table = writeTree(tmpDir(t), { "seeded.mjs": `export const rows = [{ id: "hangs", mutant: "M1", defect: "d", killedBy: [{ file: "tests/hang.test.mjs", test: "hangs" }], edits: [{ file: "src/guard.mjs", find: "n < 10", replace: "n <= 10" }] }];\n` });
  const isolated = tmpDir(t);
  const child = spawn(process.execPath, [RUN_FILE, "--root", root, "--table", table, "--timeout", "600"], { env: { PATH: process.env.PATH, TMPDIR: isolated }, stdio: "ignore" });
  const exited = new Promise((resolve) => child.on("close", (code, signal) => resolve({ code, signal })));
  for (let waited = 0; waited < 120000 && readdirSync(isolated).filter((name) => name.startsWith("mutation-report-")).length === 0; waited += 100) await new Promise((resolve) => setTimeout(resolve, 100));
  child.kill("SIGINT");
  const { code } = await exited;
  assert.equal(code, 130);
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.deepEqual(readdirSync(isolated).filter((name) => /^mutation-(?:snapshot|branch|report)-/.test(name)), []);
  assert.equal(existsSync(root), true);
});
