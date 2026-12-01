import assert from "node:assert/strict";
import { test } from "node:test";
import { runDoctor } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/run.mjs";
import { tmpDir, writeFiles } from "../seams/lib/tmp.mjs";

const check = (body) => `export async function doctorChecks(ports) {\n${body}\n}\n`;
const checksDir = (t, files) => writeFiles(tmpDir(t, "doctor-run-"), files);
const ctxFor = (dir, extra = {}) => ({ checksDir: dir, bridge: {}, home: null, account: "/nowhere", env: {}, cwd: "/nowhere", clients: new Map(), isTerminal: false, ancestor: null, ...extra });

test("calmer doctor prints the healthy lines, exits 0 and hands --json the checks", async (t) => {
  const dir = checksDir(t, { "a.mjs": check('return [{ id: "a", level: "ok", message: "A: fine", details: ["more"] }, { id: "b", level: "warn", message: "B: careful" }];') });
  const result = await runDoctor([], ctxFor(dir));
  assert.equal(result.exit, 0);
  assert.equal(result.lines[0], "A: fine");
  assert.ok(result.lines.some((text) => text.includes("B: careful")));
  assert.equal(result.lines.includes("  more"), false);
  assert.deepEqual(result.data.checks.map((entry) => entry.id), ["a", "b"]);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings.map((entry) => entry.id), ["b"]);
});

test("a red line makes exit 1 and an error entry for the envelope", async (t) => {
  const dir = checksDir(t, { "a.mjs": check('return { id: "a", level: "fail", message: "A is red" };') });
  const result = await runDoctor([], ctxFor(dir));
  assert.equal(result.exit, 1);
  assert.deepEqual(result.errors, [{ id: "a", message: "A is red" }]);
});

test("--all passes the flag to the checks, shows details and names a skipped check", async (t) => {
  const dir = checksDir(t, {
    "a.mjs": check('return { id: "a", level: "ok", message: "A", details: [`all is ${ports.all}`] };'),
    "b.mjs": `export const doctorNeeds = ["change-host"];\n${check('return { id: "b", level: "ok", message: "B" };')}`,
  });
  const plain = await runDoctor([], ctxFor(dir, { requires: () => ({ active: false, reason: "GitHub features are off here" }) }));
  assert.deepEqual(plain.lines, ["A"]);
  const all = await runDoctor(["--all"], ctxFor(dir, { requires: () => ({ active: false, reason: "GitHub features are off here" }) }));
  assert.deepEqual(all.lines, ["A", "  all is true", "Skipped b: GitHub features are off here"]);
  assert.deepEqual(all.data.checks.map((entry) => entry.id), ["a", "b"]);
});

test("an argument that doctor does not know is a usage error and no check runs", async (t) => {
  const dir = checksDir(t, { "a.mjs": check('throw new Error("must not run");') });
  for (const args of [["--bogus"], ["--fix"], ["extra"], ["--all", "--online"]]) {
    const result = await runDoctor(args, ctxFor(dir));
    assert.equal(result.exit, 2, args.join(" "));
    assert.match(result.lines[0], /usage: calmer doctor/);
  }
});

test("the ports that a check reads are the ctx values and not the machine", async (t) => {
  const dir = checksDir(t, { "a.mjs": check('return { id: "a", level: "ok", message: `${ports.cwd} ${ports.account} ${ports.home} ${ports.isTerminal} ${ports.marker}` };') });
  const result = await runDoctor([], ctxFor(dir, { marker: "m", cwd: "/work", account: "/acct", home: "/acct/.calmer", isTerminal: true }));
  assert.deepEqual(result.lines, ["/work /acct /acct/.calmer true m"]);
});
