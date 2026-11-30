import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "../tools/openspec/cli.mjs";

function guardsFolder(guards) {
  const dir = mkdtempSync(join(tmpdir(), "cli-guards-"));
  for (const [name, findings] of Object.entries(guards)) {
    writeFileSync(join(dir, `${name}.mjs`), `export const name = ${JSON.stringify(name)};\nexport async function check() { return ${JSON.stringify(findings)}; }\n`);
  }
  return dir;
}

function quiet() {
  const lines = [];
  return { lines, stdout: (line) => lines.push(line), stderr: (line) => lines.push(line) };
}

test("check runs every tree guard and passes when none finds anything", async () => {
  const guardsDir = guardsFolder({ alpha: [], beta: [] });
  const io = quiet();
  const code = await run(["check"], { root: guardsDir, guardsDir, ...io });
  assert.equal(code, 0);
  assert.ok(io.lines.some((line) => line.includes("alpha: ok")));
  assert.ok(io.lines.some((line) => line.includes("beta: ok")));
});

test("check fails and names the finding of a failing guard", async () => {
  const guardsDir = guardsFolder({ alpha: [], beta: ["a delta has text outside a block"] });
  const io = quiet();
  const code = await run(["check"], { root: guardsDir, guardsDir, ...io });
  assert.equal(code, 1);
  assert.ok(io.lines.some((line) => line.includes("beta: a delta has text outside a block")));
});

test("check skips the guards that need a base or the network", async () => {
  const guardsDir = guardsFolder({ alpha: [], prefix: ["needs a base"], "skills-exclusion": ["needs the network"] });
  const io = quiet();
  assert.equal(await run(["check"], { root: guardsDir, guardsDir, ...io }), 0);
});

test("check writes the gate report with one test per guard", async () => {
  const guardsDir = guardsFolder({ alpha: [], beta: ["finding"] });
  const reportPath = join(mkdtempSync(join(tmpdir(), "cli-report-")), "report.json");
  await run(["check"], { root: guardsDir, guardsDir, reportPath, ...quiet() });
  assert.deepEqual(JSON.parse(readFileSync(reportPath, "utf8")), { total: 2, failed: 1, skipped: 0 });
});

test("check fails when the guards folder holds no guard", async () => {
  const guardsDir = mkdtempSync(join(tmpdir(), "cli-empty-"));
  mkdirSync(join(guardsDir, "nested"));
  assert.equal(await run(["check"], { root: guardsDir, guardsDir, ...quiet() }), 1);
});

test("one named guard runs with its options", async () => {
  const guardsDir = guardsFolder({ prefix: ["outside the prefixes"] });
  const io = quiet();
  assert.equal(await run(["guard", "prefix", "--base", "origin/main"], { root: guardsDir, guardsDir, ...io }), 1);
  assert.ok(io.lines.some((line) => line.includes("prefix: outside the prefixes")));
});

test("an unknown command prints the usage", async () => {
  const io = quiet();
  assert.equal(await run(["nope"], { root: tmpdir(), ...io }), 64);
  assert.ok(io.lines.some((line) => line.startsWith("usage:")));
});
