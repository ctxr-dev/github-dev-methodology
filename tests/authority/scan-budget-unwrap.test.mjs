import assert from "node:assert/strict";
import { test } from "node:test";
import { SCAN_STEP_LIMIT, scanStepsSpent } from "../../plugins/calmer/skills/calmer/scripts/core/authority/scan-budget.mjs";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";

const RUN = "(".repeat(20000);
const PUSH = "git push origin feat/z";

function readWithoutError(text) {
  let read = null;
  assert.doesNotThrow(() => {
    read = unwrap(text);
  });
  return read;
}

test("D1156: a long run of parentheses before a push is unresolved, keeps the whole text for the lock check and records a unit", () => {
  const text = `echo ${RUN}; ${PUSH}`;
  const read = readWithoutError(text);
  assert.deepEqual(read.unresolved.map((entry) => [entry.code, entry.conditional, entry.detail === text, entry.unit]), [["unparsable", true, true, 0]]);
  assert.equal(read.units.length >= 1, true);
});

test("D1156: arithmetic commands in a row and calls in a quoted script stay inside the budget and are not unresolved", () => {
  for (const text of ["(( x = 1 ));\n".repeat(5000), `python3 -c '${"f(x);".repeat(16000)}'`, `echo $(( ${"(".repeat(1000)}1${")".repeat(1000)} ))`]) {
    const before = scanStepsSpent();
    assert.deepEqual(unwrap(text).unresolved, []);
    assert.ok(scanStepsSpent() - before < SCAN_STEP_LIMIT);
  }
});

const nested = (levels) => `echo ${"$[".repeat(levels)}1${"]".repeat(levels)}`;

test("D1157: arithmetic expansions nested up to nine levels are read, and a deeper nest is unresolved with the whole text", () => {
  assert.deepEqual(unwrap(nested(9)).unresolved, []);
  const deep = nested(10);
  assert.deepEqual(unwrap(deep).unresolved.map((entry) => [entry.code, entry.conditional, entry.detail === deep]), [["unparsable", true, true]]);
});

test("D1157: the steps to read a nest of arithmetic expansions grow linearly with its depth", () => {
  const stepsOf = (levels) => {
    const before = scanStepsSpent();
    unwrap(nested(levels));
    return scanStepsSpent() - before;
  };
  assert.ok(stepsOf(8000) <= 8.5 * stepsOf(1000));
  assert.ok(stepsOf(8000) < SCAN_STEP_LIMIT);
});

test("D1155: a call that nests quoted substitutions deeper than the stack allows is unresolved and not a crash", () => {
  const text = `echo ${'"$('.repeat(6000)}; ${PUSH}`;
  const read = readWithoutError(text);
  assert.deepEqual(read.unresolved.map((entry) => [entry.code, entry.conditional, entry.detail === text]), [["unparsable", true, true]]);
});

test("D1155: an error that is not a scan limit still reaches the caller", () => {
  assert.throws(() => unwrap(null), TypeError);
});
