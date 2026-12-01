import assert from "node:assert/strict";
import { test } from "node:test";
import { FIX_LIMITS, decideOutcome } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/decision.mjs";

const GOOD = Object.freeze({ kind: "defect", test: "fixture", diff: { lines: 120, files: 4 }, pullsOpen: true });

test("a defect with a failing fixture test, a small diff and open pull requests is a fix", () => {
  assert.deepEqual(decideOutcome(GOOD), { mode: "fix", reasons: [] });
});

test("a drift update and a docs-only fix are fixes too", () => {
  assert.equal(decideOutcome({ ...GOOD, kind: "drift" }).mode, "fix");
  assert.equal(decideOutcome({ ...GOOD, test: "docs" }).mode, "fix");
});

test("a wrong rule or a new idea is an issue only", () => {
  for (const kind of ["rule", "idea", "other"]) assert.deepEqual(decideOutcome({ ...GOOD, kind }), { mode: "issue", reasons: ["kind"] });
});

test("a missing failing test is an issue only", () => {
  assert.deepEqual(decideOutcome({ ...GOOD, test: "none" }), { mode: "issue", reasons: ["test"] });
});

test("a fix of 450 lines becomes an issue only", () => {
  assert.deepEqual(decideOutcome({ ...GOOD, diff: { lines: 450, files: 3 } }), { mode: "issue", reasons: ["size"] });
});

test("the limits are 400 lines and 20 files and the edge itself is allowed", () => {
  assert.deepEqual(FIX_LIMITS, { lines: 400, files: 20 });
  assert.equal(decideOutcome({ ...GOOD, diff: { lines: 400, files: 20 } }).mode, "fix");
  assert.deepEqual(decideOutcome({ ...GOOD, diff: { lines: 400, files: 21 } }).reasons, ["size"]);
  assert.deepEqual(decideOutcome({ ...GOOD, diff: { lines: 401, files: 20 } }).reasons, ["size"]);
});

test("pull requests closed to outsiders make an issue only", () => {
  assert.deepEqual(decideOutcome({ ...GOOD, pullsOpen: false }), { mode: "issue", reasons: ["policy"] });
});

test("every reason is listed once when several rules fail", () => {
  assert.deepEqual(decideOutcome({ kind: "idea", test: "none", diff: { lines: 900, files: 40 }, pullsOpen: false }).reasons, ["kind", "test", "size", "policy"]);
});

test("a decision before any diff exists does not judge the size", () => {
  assert.equal(decideOutcome({ ...GOOD, diff: null }).mode, "fix");
});

test("an unknown policy reading is not open", () => {
  assert.deepEqual(decideOutcome({ ...GOOD, pullsOpen: undefined }).reasons, ["policy"]);
});
