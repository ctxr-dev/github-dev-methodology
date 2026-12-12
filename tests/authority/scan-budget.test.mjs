import assert from "node:assert/strict";
import { test } from "node:test";
import { SCAN_STEP_LIMIT, ScanBudgetError, withScanBudget } from "../../plugins/calmer/skills/calmer/scripts/core/authority/scan-budget.mjs";
import { arithmeticCommand, matchClose } from "../../plugins/calmer/skills/calmer/scripts/core/authority/scan.mjs";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";

const RUN = "(".repeat(20000);
const PUSH = "git push origin feat/z";

test("D1155: a scan that reads more text than the budget allows stops with the budget error, found or not", () => {
  assert.throws(() => withScanBudget(5000, () => matchClose(RUN, 1, "(", ")")), ScanBudgetError);
  assert.throws(() => withScanBudget(5000, () => matchClose(`${"a".repeat(20000)})`, 0, "(", ")")), ScanBudgetError);
  assert.throws(() => withScanBudget(5000, () => arithmeticCommand(`((${RUN}`, 0)), ScanBudgetError);
});

test("D1155: a scan inside the budget returns its close, and every scan costs at least one step", () => {
  assert.equal(withScanBudget(1000, () => matchClose("(a(b)c)", 1, "(", ")")), 6);
  assert.throws(() => withScanBudget(2, () => [1, 2, 3].map(() => matchClose("()", 1, "(", ")"))), ScanBudgetError);
});

test("D1155: the budget is restored after a scope, also after an error, and a scan outside a scope is not limited", () => {
  assert.throws(() => withScanBudget(10, () => matchClose(RUN, 1, "(", ")")), ScanBudgetError);
  assert.equal(matchClose(`${RUN}${")".repeat(20000)}`, 1, "(", ")"), 39999);
  assert.equal(withScanBudget(1_000_000, () => withScanBudget(10, () => 1) + matchClose("(a)", 1, "(", ")")), 3);
});

test("D1155: the step limit is large enough for a call of 65,536 characters and small enough to answer in a moment", () => {
  assert.ok(SCAN_STEP_LIMIT >= 1_000_000 && SCAN_STEP_LIMIT <= 20_000_000);
});

test("D1156: a long run of parentheses before a push is unresolved, keeps the whole text for the lock check and records a unit", () => {
  const text = `echo ${RUN}; ${PUSH}`;
  const read = unwrap(text);
  assert.deepEqual(read.unresolved.map((entry) => [entry.code, entry.conditional, entry.detail === text, entry.unit]), [["unparsable", true, true, 0]]);
  assert.equal(read.units.length >= 1, true);
});

test("D1156: arithmetic commands in a row and calls in a quoted script stay inside the budget and are not unresolved", () => {
  const started = performance.now();
  for (const text of ["(( x = 1 ));\n".repeat(5000), `python3 -c '${"f(x);".repeat(16000)}'`, `echo $(( ${"(".repeat(1000)}1${")".repeat(1000)} ))`]) {
    assert.deepEqual(unwrap(text).unresolved, []);
  }
  assert.ok(performance.now() - started < 3000);
});

test("D1155: a call that nests quoted substitutions deeper than the stack allows is unresolved and not a crash", () => {
  const text = `echo ${'"$('.repeat(6000)}; ${PUSH}`;
  const read = unwrap(text);
  assert.deepEqual(read.unresolved.map((entry) => [entry.code, entry.conditional, entry.detail === text]), [["unparsable", true, true]]);
});

test("D1155: an error that is not a scan limit still reaches the caller", () => {
  assert.throws(() => unwrap(null), TypeError);
});
