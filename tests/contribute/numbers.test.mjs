import assert from "node:assert/strict";
import { test } from "node:test";
import { strayCounts } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/numbers.mjs";

const RECORD = Object.freeze(["failed: 1 of 1 tests (exit 1)", "passed: 1 of 1 tests (exit 0)", "unit: 10 run, 0 failed, 0 skipped"]);
const KEYS = Object.freeze(["area", "summary", "wrong", "changed"]);
const stray = (text) => strayCounts({ text, keys: KEYS, allowed: RECORD });

test("E16: a count of tests or checks that the record does not hold is stray in every kind of phrase", () => {
  const claims = [
    ["all 120 tests pass", ["120"]],
    ["120/120 tests passed", ["120"]],
    ["12 of 40 specs passed", ["12", "40"]],
    ["tests: 120", ["120"]],
    ["Result: 3 failing", ["3"]],
    ["15 checks ran green", ["15"]],
    ["about 7 new test cases", ["7"]],
    ["passed = 300", ["300"]],
    ["ALL 99 TESTS PASS", ["99"]],
  ];
  for (const [changed, expected] of claims) assert.deepEqual(stray({ changed }), expected, changed);
});

test("E16: a count that the record holds is not stray, and a stray one beside it still is", () => {
  assert.deepEqual(stray({ changed: "1 test fails before the change and 1 test passes after it." }), []);
  assert.deepEqual(stray({ changed: "10 checks ran in the unit step." }), []);
  assert.deepEqual(stray({ changed: "1 of 500 tests passed." }), ["500"]);
  assert.deepEqual(stray({ changed: "0 failed and 7 passed." }), ["7"]);
});

test("E16: every free-text key of the pull request is read", () => {
  for (const key of KEYS) assert.deepEqual(stray({ [key]: "all 77 tests pass" }), ["77"], key);
});

test("E16: other numbers are the agent's own words and are not stray", () => {
  const plain = [
    "The constant now holds 42 and a test pins it.",
    "The answer constant held 41, so every caller got a value that was one too small.",
    "gh 2.110.0 prints a different line than 2.109.0 did.",
    "The check fails on Node 22 when the path has 3 parts.",
    "It retried 3 times and waited 20 seconds.",
    "The sha256 and utf8 helpers read 4096 bytes.",
    "A test that fails now and passes after.",
    "The v2 tests and the sha256 checks pass, as the es2020 specs did.",
  ];
  for (const changed of plain) assert.deepEqual(stray({ changed }), [], changed);
});

test("E16: a number is judged by its digits, so leading zeros and a repeated number do not hide it", () => {
  assert.deepEqual(stray({ changed: "007 tests pass and 007 specs pass" }), ["7"]);
  assert.deepEqual(stray({ changed: "001 test passes" }), []);
});

test("E16: a missing or non-text key and a record without lines are read as empty", () => {
  const silent = { text: { changed: 5 }, keys: KEYS, allowed: [undefined, null] };
  assert.doesNotThrow(() => strayCounts(silent));
  assert.deepEqual(strayCounts(silent), []);
  const loud = { text: { changed: "all 8 tests pass" }, keys: KEYS, allowed: [undefined, null] };
  assert.doesNotThrow(() => strayCounts(loud));
  assert.deepEqual(strayCounts(loud), ["8"]);
});
