import assert from "node:assert/strict";
import { test } from "node:test";
import { CHECK_STEPS, MATRIX_LEGS, entryProblems, entryShapeProblems, nodeAtLeast, verify } from "../tools/gate/verify.mjs";

const FINGERPRINT = "a".repeat(64);
const passing = (name) => ({ name, total: 4, failed: 0, skipped: 0 });
const checkWith = (replacement) => CHECK_STEPS.map((name) => (name === replacement.name ? replacement : passing(name)));

function completeRecord(overrides = {}) {
  return {
    v: 1,
    fingerprint: FINGERPRINT,
    gateDigest: "b".repeat(64),
    at: "2026-11-30T10:00:00.000Z",
    node: "22.22.3",
    os: "darwin",
    arch: "arm64",
    check: CHECK_STEPS.map(passing),
    matrix: MATRIX_LEGS.map(passing),
    "e2e-live": [passing("live")],
    "e2e-clients": [passing("clients")],
    evals: [passing("evals")],
    ...overrides,
  };
}

const verdict = (record, release = false) => verify({ record, fingerprint: FINGERPRINT, release });
const problemsText = (result) => result.problems.join("\n");

test("a complete record passes for a push and for a release", () => {
  assert.deepEqual(verdict(completeRecord()), { ok: true, problems: [] });
  assert.deepEqual(verdict(completeRecord(), true), { ok: true, problems: [] });
});

test("a stale record fails: its fingerprint is for another tree", () => {
  const result = verify({ record: completeRecord(), fingerprint: "c".repeat(64) });
  assert.equal(result.ok, false);
  assert.match(result.problems[0], /another tree/);
});

test("no record at all fails", () => {
  assert.deepEqual(verdict(null), { ok: false, problems: ["no record covers this tree"] });
});

test("a skipped test, a surviving mutant and a step that ran no test each fail", () => {
  for (const [bad, pattern] of [
    [{ name: "unit", total: 5, failed: 0, skipped: 1 }, /unit: 1 skipped/],
    [{ name: "mutate", total: 9, failed: 2, skipped: 0 }, /mutate: 2 failed/],
    [{ name: "e2e", total: 0, failed: 0, skipped: 0 }, /e2e: ran no test/],
  ]) {
    const result = verdict(completeRecord({ check: checkWith(bad) }));
    assert.equal(result.ok, false);
    assert.match(problemsText(result), pattern);
  }
});

test("a hand-written record with a missing step, total 0 or no section fails", () => {
  const missing = completeRecord({ check: CHECK_STEPS.slice(1).map(passing) });
  assert.match(problemsText(verdict(missing)), /check: unit is missing/);
  const empty = completeRecord({ check: CHECK_STEPS.map((name) => ({ name, total: 0, failed: 0, skipped: 0 })) });
  assert.equal(verdict(empty).problems.length, CHECK_STEPS.length);
  assert.equal(verdict(completeRecord({ check: undefined })).ok, false);
});

test("a step that did not run makes the record partial and verify refuses it everywhere", () => {
  const check = checkWith({ name: "plugin", notRun: "claude was not found" });
  assert.deepEqual(verdict(completeRecord({ check })).problems, ["check: plugin: not run (claude was not found)"]);
  assert.equal(verdict(completeRecord({ check }), true).ok, false);
});

test("a step whose npm script does not exist yet is absent: only e2e and mutate, and never for a release", () => {
  const absent = (name) => ({ name, absent: `no ${name} script in package.json` });
  assert.equal(verdict(completeRecord({ check: checkWith(absent("e2e")) })).ok, true);
  assert.equal(verdict(completeRecord({ check: checkWith(absent("mutate")) })).ok, true);
  assert.match(problemsText(verdict(completeRecord({ check: checkWith(absent("unit")) }))), /only e2e and mutate of check may be absent/);
  assert.match(problemsText(verdict(completeRecord({ check: checkWith(absent("e2e")) }), true)), /absent \(no e2e script[^)]*\), and a release needs every step/);
  const sectionAbsent = completeRecord({ evals: [absent("e2e")] });
  assert.match(problemsText(verdict(sectionAbsent, true)), /evals: e2e: absent/);
});

test("an entry with counts that are not numbers or a reason that is empty fails", () => {
  assert.deepEqual(entryShapeProblems({ name: "unit", total: "3", failed: 0, skipped: 0 }), ["unit: total, failed and skipped must be counts"]);
  assert.deepEqual(entryShapeProblems({ name: "unit", notRun: "" }), ["unit: notRun needs a reason"]);
  assert.deepEqual(entryShapeProblems({ name: "unit", absent: 1 }), ["unit: absent needs a reason"]);
  assert.deepEqual(entryShapeProblems(null), ["an entry has no name"]);
  assert.deepEqual(entryProblems({ name: "unit", total: 2.5, failed: 0, skipped: 0 }), ["unit: total, failed and skipped must be counts"]);
});

test("the record must have run on Node 22.22.3 or later", () => {
  assert.equal(verdict(completeRecord({ node: "22.22.2" })).ok, false);
  assert.equal(verdict(completeRecord({ node: "26.13.1" })).ok, true);
  assert.equal(nodeAtLeast("22.22.3"), true);
  assert.equal(nodeAtLeast("22.9.9"), false);
  assert.equal(nodeAtLeast("20.19.0"), false);
});

test("the release needs all five sections, each complete, and a push needs only check", () => {
  assert.match(problemsText(verdict(completeRecord({ matrix: undefined }), true)), /matrix: no section/);
  const noLinux = completeRecord({ matrix: [passing("macos")] });
  assert.match(problemsText(verdict(noLinux, true)), /matrix: node22 is missing/);
  assert.equal(verdict(completeRecord({ evals: [] }), true).ok, false);
  assert.equal(verdict(completeRecord({ matrix: undefined })).ok, true);
});

test("a step listed twice, a missing gateDigest and a wrong version fail", () => {
  const twice = completeRecord({ check: [...CHECK_STEPS.map(passing), passing("unit")] });
  assert.match(problemsText(verdict(twice)), /unit is listed twice/);
  assert.equal(verdict(completeRecord({ gateDigest: "x" })).ok, false);
  assert.equal(verdict(completeRecord({ v: 2 })).ok, false);
});
