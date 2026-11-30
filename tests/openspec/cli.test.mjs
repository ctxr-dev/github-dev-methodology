import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chmodSync, mkdtempSync, mkdirSync, readdirSync, writeFileSync, readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { OUT_OF_TREE_CHECK, TREE_GUARDS, run } from "../tools/openspec/cli.mjs";

const REAL_GUARDS_DIR = join(import.meta.dirname, "..", "tools", "openspec", "guards");

function guardsFolder(guards) {
  const dir = mkdtempSync(join(tmpdir(), "cli-guards-"));
  for (const [name, findings] of Object.entries(guards)) {
    writeFileSync(join(dir, `${name}.mjs`), `export const name = ${JSON.stringify(name)};\nexport async function check() { return ${JSON.stringify(findings)}; }\n`);
  }
  return dir;
}

function optionEchoGuard(dir, name, option) {
  writeFileSync(join(dir, `${name}.mjs`), `export async function check(options) { return [String(options.${option})]; }\n`);
}

function lockedState(tools) {
  const state = mkdtempSync(join(tmpdir(), "cli-state-"));
  for (const tool of tools) {
    const bin = join(state, "tools", tool, "node_modules", ".bin", tool);
    mkdirSync(dirname(bin), { recursive: true });
    writeFileSync(bin, "#!/bin/sh\n");
    chmodSync(bin, 0o755);
  }
  return state;
}

const binOf = (state, tool) => join(state, "tools", tool, "node_modules", ".bin", tool);

function quiet() {
  const lines = [];
  return { lines, stdout: (line) => lines.push(line), stderr: (line) => lines.push(line) };
}

const checkRun = (dir, treeGuards, extra = {}) => {
  const io = quiet();
  return run(["check"], { root: dir, guardsDir: dir, treeGuards, env: {}, ...extra, ...io }).then((code) => ({ code, io }));
};

test("check runs every listed guard and passes when none finds anything", async () => {
  const guardsDir = guardsFolder({ alpha: [], beta: [] });
  const { code, io } = await checkRun(guardsDir, ["alpha", "beta"]);
  assert.equal(code, 0);
  assert.ok(io.lines.some((line) => line.includes("alpha: ok")));
  assert.ok(io.lines.some((line) => line.includes("beta: ok")));
});

test("check fails and names the finding of a failing guard", async () => {
  const guardsDir = guardsFolder({ alpha: [], beta: ["a delta has text outside a block"] });
  const { code, io } = await checkRun(guardsDir, ["alpha", "beta"]);
  assert.equal(code, 1);
  assert.ok(io.lines.some((line) => line.includes("beta: a delta has text outside a block")));
});

test("check leaves out the guards that need a base or the network, and does not call them unlisted", async () => {
  const guardsDir = guardsFolder({ alpha: [], prefix: ["needs a base"], "skills-exclusion": ["needs the network"] });
  const { code, io } = await checkRun(guardsDir, ["alpha"]);
  assert.equal(code, 0);
  assert.ok(!io.lines.some((line) => line.includes("prefix") || line.includes("skills-exclusion")));
});

test("check writes the gate report with one test per guard", async () => {
  const guardsDir = guardsFolder({ alpha: [], beta: ["finding"] });
  const reportPath = join(mkdtempSync(join(tmpdir(), "cli-report-")), "report.json");
  await checkRun(guardsDir, ["alpha", "beta"], { reportPath });
  assert.deepEqual(JSON.parse(readFileSync(reportPath, "utf8")), { total: 2, failed: 1, skipped: 0 });
});

test("the report path is read from GATE_REPORT in the environment", async () => {
  const guardsDir = guardsFolder({ alpha: [] });
  const reportPath = join(mkdtempSync(join(tmpdir(), "cli-report-")), "report.json");
  await checkRun(guardsDir, ["alpha"], { reportPath: undefined, env: { GATE_REPORT: reportPath } });
  assert.deepEqual(JSON.parse(readFileSync(reportPath, "utf8")), { total: 1, failed: 0, skipped: 0 });
});

test("check fails on a listed guard whose file is missing and still runs the others", async () => {
  const guardsDir = guardsFolder({ alpha: [] });
  const reportPath = join(mkdtempSync(join(tmpdir(), "cli-report-")), "report.json");
  const { code, io } = await checkRun(guardsDir, ["alpha", "gamma"], { reportPath });
  assert.equal(code, 1);
  assert.ok(io.lines.some((line) => line.includes("alpha: ok")));
  assert.ok(io.lines.some((line) => line.startsWith("gamma: ") && line.includes("gamma.mjs is missing")));
  assert.deepEqual(JSON.parse(readFileSync(reportPath, "utf8")), { total: 2, failed: 1, skipped: 0 });
});

test("check fails on a guard file that the list does not name and does not run it", async () => {
  const guardsDir = guardsFolder({ alpha: [], stray: [] });
  const reportPath = join(mkdtempSync(join(tmpdir(), "cli-report-")), "report.json");
  const { code, io } = await checkRun(guardsDir, ["alpha"], { reportPath });
  assert.equal(code, 1);
  assert.ok(io.lines.some((line) => line.startsWith("stray: ") && line.includes("not in the list of tree guards")));
  assert.ok(!io.lines.some((line) => line.includes("stray: ok")));
  assert.deepEqual(JSON.parse(readFileSync(reportPath, "utf8")), { total: 2, failed: 1, skipped: 0 });
});

test("a folder with no guard file fails every listed guard", async () => {
  const guardsDir = mkdtempSync(join(tmpdir(), "cli-empty-"));
  mkdirSync(join(guardsDir, "nested"));
  assert.equal((await checkRun(guardsDir, ["alpha", "beta"])).code, 1);
});

test("the list of tree guards is the real guards folder without prefix and skills-exclusion", () => {
  const onDisk = readdirSync(REAL_GUARDS_DIR).filter((file) => file.endsWith(".mjs")).map((file) => file.slice(0, -".mjs".length));
  assert.deepEqual(OUT_OF_TREE_CHECK, ["prefix", "skills-exclusion"]);
  assert.deepEqual([...TREE_GUARDS].sort(), onDisk.filter((name) => !OUT_OF_TREE_CHECK.includes(name)).sort());
  assert.deepEqual(TREE_GUARDS, ["delta-lint", "disjoint", "fingerprint", "ledger", "pin", "receipts", "refs", "validate"]);
});

test("one named guard runs with its options", async () => {
  const guardsDir = guardsFolder({ prefix: ["outside the prefixes"] });
  const io = quiet();
  assert.equal(await run(["guard", "prefix", "--base", "origin/main"], { root: guardsDir, guardsDir, ...io }), 1);
  assert.ok(io.lines.some((line) => line.includes("prefix: outside the prefixes")));
});

test("a guard that needs openspec gets the locked binary of the state folder", async () => {
  const state = lockedState(["openspec"]);
  const guardsDir = mkdtempSync(join(tmpdir(), "cli-bins-"));
  optionEchoGuard(guardsDir, "validate", "openspecBin");
  optionEchoGuard(guardsDir, "pin", "openspecBin");
  for (const name of ["validate", "pin"]) {
    const io = quiet();
    assert.equal(await run(["guard", name], { root: guardsDir, guardsDir, env: { GATE_STATE_DIR: state }, ...io }), 1);
    assert.deepEqual(io.lines, [`${name}: ${binOf(state, "openspec")}`]);
  }
});

test("skills-exclusion gets the locked skills binary", async () => {
  const state = lockedState(["openspec", "skills"]);
  const guardsDir = mkdtempSync(join(tmpdir(), "cli-bins-"));
  optionEchoGuard(guardsDir, "skills-exclusion", "skillsBin");
  const io = quiet();
  await run(["guard", "skills-exclusion"], { root: guardsDir, guardsDir, env: { GATE_STATE_DIR: state }, ...io });
  assert.deepEqual(io.lines, [`skills-exclusion: ${binOf(state, "skills")}`]);
});

test("a guard that needs a tool fails with the bootstrap message when the locked copy is missing", async () => {
  const state = lockedState([]);
  const guardsDir = mkdtempSync(join(tmpdir(), "cli-bins-"));
  optionEchoGuard(guardsDir, "validate", "openspecBin");
  writeFileSync(join(guardsDir, "alpha.mjs"), "export async function check() { return []; }\n");
  const { code, io } = await checkRun(guardsDir, ["alpha", "validate"], { env: { GATE_STATE_DIR: state } });
  assert.equal(code, 1);
  assert.ok(io.lines.some((line) => line.startsWith("validate: openspec is not installed from its lockfile") && line.includes("npm run dev:bootstrap")));
  assert.ok(io.lines.some((line) => line.includes("alpha: ok")));
});

test("a guard that needs no tool runs without any state folder", async () => {
  const guardsDir = guardsFolder({ refs: [] });
  const io = quiet();
  assert.equal(await run(["guard", "refs"], { root: guardsDir, guardsDir, env: {}, ...io }), 0);
});

test("an unknown command prints the usage", async () => {
  const io = quiet();
  assert.equal(await run(["nope"], { root: tmpdir(), ...io }), 64);
  assert.ok(io.lines.some((line) => line.startsWith("usage:")));
});
