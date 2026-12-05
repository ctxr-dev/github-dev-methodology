import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CHECK_STEPS, readCheckRecord, recordBlock, recordLines, treeFingerprint } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/check-record.mjs";
import { CHECK_STEPS as GATE_STEPS } from "../tools/gate/verify.mjs";
import { createGit } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/git.mjs";
import { treeEntries, treeFingerprint as gateFingerprint } from "../tools/gate/fingerprint.mjs";
import { git as plainGit, makeEnv } from "../worktrees/lib/env.mjs";
import { writeFiles } from "../seams/lib/tmp.mjs";

const RAN = (name, total = 10) => ({ name, total, failed: 0, skipped: 0 });
const GREEN = [RAN("unit", 4810), RAN("e2e", 15), RAN("openspec", 3), RAN("mutate", 30), RAN("e2e:clients", 1), RAN("e2e:live", 1), RAN("plugin", 2)];
const replacing = (...entries) => GREEN.map((step) => entries.find((entry) => entry.name === step.name) ?? step);
const NO_TOKEN = { name: "e2e:live", notRun: "unavailable: no token" };
const NO_CLIENT = { name: "e2e:clients", notRun: "unavailable: no client installed" };

function setUp(t) {
  const world = makeEnv(t);
  writeFiles(world.repo, { "src/a.mjs": "export const a = 1;\n", "docs/readme.md": "hi\n" });
  plainGit(world.repo, "add", "-A");
  plainGit(world.repo, "commit", "-q", "-m", "work");
  const head = plainGit(world.repo, "rev-parse", "HEAD");
  const git = createGit({ exec: world.exec });
  const fingerprint = treeFingerprint(git, world.repo, head);
  const evidence = join(world.home, "repos", "github.com", "ctxr-dev", "calmer", "evidence");
  mkdirSync(evidence, { recursive: true });
  const save = (record, name = fingerprint) => writeFileSync(join(evidence, `${name}.json`), `${JSON.stringify(record)}\n`);
  const read = () => readCheckRecord({ git, cwd: world.repo, head, home: world.home });
  return { ...world, head, git, fingerprint, save, read };
}

test("the tree fingerprint is the one the gate computes", (t) => {
  const s = setUp(t);
  assert.equal(s.fingerprint, gateFingerprint(treeEntries(s.repo, s.head)));
  assert.match(s.fingerprint, /^[0-9a-f]{64}$/);
});

test("a complete green record covers the head and gives a non-draft with the counts", (t) => {
  const s = setUp(t);
  s.save({ v: 1, fingerprint: s.fingerprint, node: "22.22.3", check: GREEN });
  const found = s.read();
  assert.deepEqual({ found: found.found, complete: found.complete, treeId: found.treeId, notRun: found.notRun }, { found: true, complete: true, treeId: s.fingerprint, notRun: [] });
  assert.deepEqual(found.steps.map((step) => step.name), CHECK_STEPS);
});

test("a step that was not run makes the record partial and is named with its reason", (t) => {
  const s = setUp(t);
  s.save({ v: 1, fingerprint: s.fingerprint, node: "22.22.3", check: replacing({ name: "plugin", notRun: "claude was not found" }) });
  const found = s.read();
  assert.equal(found.complete, false);
  assert.deepEqual(found.notRun, [{ name: "plugin", reason: "claude was not found" }]);
});

test("a step that is missing from the record counts as not run", (t) => {
  const s = setUp(t);
  s.save({ v: 1, fingerprint: s.fingerprint, node: "22.22.3", check: GREEN.filter((step) => step.name !== "plugin") });
  assert.deepEqual(s.read().notRun, [{ name: "plugin", reason: "the record has no plugin step" }]);
});

test("e2e and mutate may be absent and the record is still complete", (t) => {
  const s = setUp(t);
  s.save({ v: 1, fingerprint: s.fingerprint, node: "22.22.3", check: replacing({ name: "e2e", absent: "no e2e script" }, { name: "mutate", absent: "no mutate script" }) });
  assert.equal(s.read().complete, true);
});

test("a failed, skipped or empty step is not green", (t) => {
  const s = setUp(t);
  s.save({ v: 1, fingerprint: s.fingerprint, node: "22.22.3", check: replacing({ ...RAN("unit"), failed: 1 }, { ...RAN("e2e"), skipped: 2 }, RAN("openspec", 0)) });
  const found = s.read();
  assert.equal(found.complete, false);
  assert.deepEqual(found.problems.map((line) => line.split(":")[0]), ["unit", "e2e", "openspec"]);
});

test("no record for the head gives a draft that names the check itself", (t) => {
  const s = setUp(t);
  const found = s.read();
  assert.deepEqual({ found: found.found, complete: found.complete }, { found: false, complete: false });
  assert.deepEqual(found.notRun, [{ name: "check", reason: "no record covers this tree" }]);
});

test("a record for another tree is not a record for the head", (t) => {
  const s = setUp(t);
  s.save({ v: 1, fingerprint: "0".repeat(64), node: "22.22.3", check: GREEN });
  assert.equal(s.read().found, false);
  s.save({ v: 1, fingerprint: "0".repeat(64), node: "22.22.3", check: GREEN }, s.fingerprint);
  assert.equal(s.read().found, false);
});

test("a damaged record file counts as no record", (t) => {
  const s = setUp(t);
  s.save("not an object");
  assert.equal(s.read().found, false);
});

test("the record block holds the tree id first and one line per step and stays under twenty lines", (t) => {
  const s = setUp(t);
  s.save({ v: 1, fingerprint: s.fingerprint, node: "22.22.3", check: replacing({ name: "plugin", notRun: "claude was not found" }) });
  const lines = recordBlock(s.read()).split("\n");
  assert.equal(lines[0], `tree id: ${s.fingerprint}`);
  assert.equal(lines.length, 1 + CHECK_STEPS.length);
  assert.match(lines[1], /^unit: 4810 run, 0 failed, 0 skipped$/);
  assert.match(lines[7], /^plugin: not run \(claude was not found\)$/);
});

test("E16: the record lines are the step lines without the tree id, and a missing record has the one line of its block", (t) => {
  const s = setUp(t);
  s.save({ v: 1, fingerprint: s.fingerprint, node: "22.22.3", check: replacing({ name: "plugin", notRun: "claude was not found" }) });
  const found = s.read();
  assert.deepEqual(recordLines(found), recordBlock(found).split("\n").slice(1));
  assert.equal(recordLines(found).length, CHECK_STEPS.length);
  assert.ok(recordLines(found).every((line) => !line.includes(s.fingerprint)));
  assert.deepEqual(recordLines({ found: false, treeId: s.fingerprint }), ["check: not run (no record covers this tree)"]);
});

test("the steps of a contribution check are the steps of the gate, in the same order", () => {
  assert.deepEqual(CHECK_STEPS, GATE_STEPS);
});

test("a live or client step that is unavailable does not make the record partial and is still reported as not run", (t) => {
  const s = setUp(t);
  s.save({ v: 1, fingerprint: s.fingerprint, node: "22.22.3", check: replacing(NO_CLIENT, NO_TOKEN) });
  const found = s.read();
  assert.equal(found.complete, true);
  assert.deepEqual(found.problems, []);
  assert.deepEqual(found.notRun, [{ name: "e2e:clients", reason: NO_CLIENT.notRun }, { name: "e2e:live", reason: NO_TOKEN.notRun }]);
  const lines = recordBlock(found).split("\n");
  assert.equal(lines[5], "e2e:clients: not run (unavailable: no client installed)");
  assert.equal(lines[6], "e2e:live: not run (unavailable: no token)");
});

test("an unavailable step is never counted as run", (t) => {
  const s = setUp(t);
  s.save({ v: 1, fingerprint: s.fingerprint, node: "22.22.3", check: replacing(NO_TOKEN) });
  assert.equal(s.read().steps.find((step) => step.name === "e2e:live").state, "unavailable");
});

test("an unavailable offline step still makes the record partial", (t) => {
  const s = setUp(t);
  s.save({ v: 1, fingerprint: s.fingerprint, node: "22.22.3", check: replacing({ name: "unit", notRun: "unavailable: no disk" }) });
  const found = s.read();
  assert.equal(found.complete, false);
  assert.deepEqual(found.notRun, [{ name: "unit", reason: "unavailable: no disk" }]);
});

test("a live step that was not run for another reason makes the record partial", (t) => {
  const s = setUp(t);
  s.save({ v: 1, fingerprint: s.fingerprint, node: "22.22.3", check: replacing({ name: "e2e:live", notRun: "no e2e:live script in package.json" }) });
  const found = s.read();
  assert.equal(found.complete, false);
  assert.deepEqual(found.notRun, [{ name: "e2e:live", reason: "no e2e:live script in package.json" }]);
});

test("a failed live step makes the record not green", (t) => {
  const s = setUp(t);
  s.save({ v: 1, fingerprint: s.fingerprint, node: "22.22.3", check: replacing({ ...RAN("e2e:live", 1), failed: 1 }) });
  const found = s.read();
  assert.equal(found.complete, false);
  assert.deepEqual(found.problems, ["e2e:live: 1 failed"]);
});
