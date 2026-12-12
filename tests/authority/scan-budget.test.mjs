import assert from "node:assert/strict";
import { test } from "node:test";
import { lex } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lexer.mjs";
import { SCAN_STEP_LIMIT, ScanBudgetError, scanStepsSpent, withScanBudget } from "../../plugins/calmer/skills/calmer/scripts/core/authority/scan-budget.mjs";
import { arithmeticCommand, matchClose } from "../../plugins/calmer/skills/calmer/scripts/core/authority/scan.mjs";

const RUN = "(".repeat(20000);

test("D1155: a scan that reads more text than the budget allows stops with the budget error, found or not", () => {
  assert.throws(() => withScanBudget(5000, () => matchClose(RUN, 1, "(", ")")), ScanBudgetError);
  assert.throws(() => withScanBudget(5000, () => matchClose(`${"a".repeat(20000)})`, 0, "(", ")")), ScanBudgetError);
  assert.throws(() => withScanBudget(5000, () => arithmeticCommand(`((${RUN}`, 0)), ScanBudgetError);
});

test("D1155: the plain bracket count of an arithmetic command is charged on top of its bracket scan, found or not", () => {
  const found = `((${"a".repeat(20000)}))`;
  const lost = `(( ' ( ( ${"a".repeat(20000)} ' ))`;
  assert.deepEqual(withScanBudget(1_000_000, () => arithmeticCommand(found, 0)), { end: 20004, split: false });
  assert.equal(withScanBudget(1_000_000, () => arithmeticCommand(lost, 0).split), true);
  assert.throws(() => withScanBudget(30000, () => arithmeticCommand(found, 0)), ScanBudgetError);
  assert.throws(() => withScanBudget(30000, () => arithmeticCommand(lost, 0)), ScanBudgetError);
});

test("D1155: a scan inside the budget returns its close, and every scan costs at least one step", () => {
  assert.equal(withScanBudget(1000, () => matchClose("(a(b)c)", 1, "(", ")")), 6);
  assert.throws(() => withScanBudget(2, () => [1, 2, 3].map(() => matchClose("()", 1, "(", ")"))), ScanBudgetError);
});

test("D1155: the budget is restored after a scope, also after an error, and a scan outside a scope is not limited", () => {
  assert.throws(() => withScanBudget(10, () => matchClose(RUN, 1, "(", ")")), ScanBudgetError);
  let outside = null;
  assert.doesNotThrow(() => {
    outside = matchClose(`${RUN}${")".repeat(20000)}`, 1, "(", ")");
  });
  assert.equal(outside, 39999);
  assert.equal(withScanBudget(1_000_000, () => withScanBudget(10, () => 1) + matchClose("(a)", 1, "(", ")")), 3);
});

test("D1155: the step limit is large enough for a call of 65,536 characters and small enough to answer in a moment", () => {
  assert.ok(SCAN_STEP_LIMIT >= 1_000_000 && SCAN_STEP_LIMIT <= 20_000_000);
});

test("D1155: the quoted words of an arithmetic command are the words inside its own span, not the quoted words before it", () => {
  assert.deepEqual(lex("echo 'a'; (( 1 ))").arithmetic, []);
  assert.deepEqual(lex("echo 'a'; (( x = 'b' )); echo 'c'").arithmetic, [{ kind: "arith", text: "b" }]);
  assert.deepEqual(lex("(( x = 'b' )); (( y = 'd' ))").arithmetic, [{ kind: "arith", text: "b" }, { kind: "arith", text: "d" }]);
});

test("D1157: the steps spent are readable, count what every scan is charged, also outside a scope and past a spent budget", () => {
  const before = scanStepsSpent();
  matchClose("(a(b)c)", 1, "(", ")");
  assert.equal(scanStepsSpent() - before, 6);
  const unscoped = scanStepsSpent();
  matchClose(`${"a".repeat(1000)})`, 0, "(", ")");
  assert.equal(scanStepsSpent() - unscoped, 1001);
  const scoped = scanStepsSpent();
  assert.throws(() => withScanBudget(10, () => matchClose("a".repeat(2000), 0, "(", ")")), ScanBudgetError);
  assert.equal(scanStepsSpent() - scoped, 2001);
});
