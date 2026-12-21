import assert from "node:assert/strict";
import { test } from "node:test";
import { CHECK_STEPS, CLIENTS, MATRIX_ENTRIES, MATRIX_LEGS, UNAVAILABLE_ALLOWED, entryProblems, entryShapeProblems, nodeAtLeast, verify } from "../tools/gate/verify.mjs";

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
    matrix: MATRIX_ENTRIES.map(passing),
    "e2e-live": [passing("live")],
    "e2e-clients": CLIENTS.map(passing),
    evals: CLIENTS.map(passing),
    ...overrides,
  };
}

const GATE_DIGEST = "b".repeat(64);
const verdict = (record, release = false) => verify({ record, fingerprint: FINGERPRINT, gateDigest: GATE_DIGEST, release });
const problemsText = (result) => result.problems.join("\n");

test("a complete record passes for a push and for a release", () => {
  assert.deepEqual(verdict(completeRecord()), { ok: true, problems: [] });
  assert.deepEqual(verdict(completeRecord(), true), { ok: true, problems: [] });
});

test("a stale record fails: its fingerprint is for another tree", () => {
  const result = verify({ record: completeRecord(), fingerprint: "c".repeat(64), gateDigest: GATE_DIGEST });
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

const unavailable = (name, reason = "no token") => ({ name, notRun: `unavailable: ${reason}` });

test("the check names the two runners as steps", () => {
  assert.ok(CHECK_STEPS.includes("e2e:clients"));
  assert.ok(CHECK_STEPS.includes("e2e:live"));
});

test("an unavailable step does not fail a push record, and a plain not-run step still does", () => {
  const check = checkWith(unavailable("e2e:live"));
  assert.deepEqual(verdict(completeRecord({ check })), { ok: true, problems: [] });
  const both = completeRecord({ check: check.map((entry) => (entry.name === "e2e:clients" ? unavailable("e2e:clients", "run under a client") : entry)) });
  assert.equal(verdict(both).ok, true);
  const plain = checkWith({ name: "e2e:live", notRun: "no e2e:live script in package.json" });
  assert.match(problemsText(verdict(completeRecord({ check: plain }))), /e2e:live: not run \(no e2e:live script/);
});

test("a release refuses an unavailable step in any section, naming the step and the reason", () => {
  const inCheck = verdict(completeRecord({ check: checkWith(unavailable("plugin", "no token")) }), true);
  assert.equal(inCheck.ok, false);
  assert.match(problemsText(inCheck), /check: plugin: unavailable \(no token\), and a release needs every step to run/);
  const inSection = verdict(completeRecord({ "e2e-live": [unavailable("live scenarios", "plan cannot run")] }), true);
  assert.match(problemsText(inSection), /e2e-live: live scenarios: unavailable \(plan cannot run\), and a release needs every step to run/);
});

test("the list of steps that a release lets be unavailable is empty", () => {
  assert.deepEqual(UNAVAILABLE_ALLOWED, []);
});

test("a step on the explicit list may be unavailable in a release, and only that step", () => {
  const options = { section: "check", release: true, unavailableAllowed: ["e2e:live"] };
  assert.deepEqual(entryProblems(unavailable("e2e:live"), options), []);
  assert.match(entryProblems(unavailable("e2e:clients"), options)[0], /unavailable/);
});

test("an unavailable entry needs a reason after the prefix to count as unavailable", () => {
  assert.match(problemsText(verdict(completeRecord({ check: checkWith({ name: "plugin", notRun: "unavailable: " }) }))), /plugin: not run/);
});

const withoutEntry = (name) => MATRIX_ENTRIES.filter((entry) => entry !== name).map(passing);

test("the matrix a release needs is every leg, then the tarball entry and the skills-exclusion guard that the matrix writer emits", () => {
  assert.deepEqual(MATRIX_ENTRIES, [...MATRIX_LEGS, "tarball", "skills-exclusion"]);
});

test("a release record whose matrix lacks the tarball entry fails", () => {
  const result = verdict(completeRecord({ matrix: withoutEntry("tarball") }), true);
  assert.equal(result.ok, false);
  assert.match(problemsText(result), /matrix: tarball is missing/);
});

test("a release record whose matrix lacks the skills-exclusion guard fails", () => {
  const result = verdict(completeRecord({ matrix: withoutEntry("skills-exclusion") }), true);
  assert.equal(result.ok, false);
  assert.match(problemsText(result), /matrix: skills-exclusion is missing/);
});

test("a release record whose matrix names only the legs fails and names both missing entries", () => {
  const result = verdict(completeRecord({ matrix: MATRIX_LEGS.map(passing) }), true);
  assert.match(problemsText(result), /matrix: tarball is missing/);
  assert.match(problemsText(result), /matrix: skills-exclusion is missing/);
});

test("a record whose gateDigest is not the digest of the tree fails", () => {
  const result = verdict(completeRecord({ gateDigest: "d".repeat(64) }));
  assert.equal(result.ok, false);
  assert.match(problemsText(result), /gateDigest differs/);
});

test("a verify call that gives no digest of the tree fails closed", () => {
  const result = verify({ record: completeRecord(), fingerprint: FINGERPRINT });
  assert.equal(result.ok, false);
  assert.match(problemsText(result), /no gateDigest to compare/);
});
