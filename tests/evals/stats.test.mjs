import assert from "node:assert/strict";
import { test } from "node:test";
import { CONFIDENCE, formatCount, percent, upperBound } from "../../evals/graders/stats.mjs";

const near = (actual, expected, tolerance = 0.0006) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

test("the confidence is 95 percent and one sided", () => {
  assert.equal(CONFIDENCE, 0.95);
});

test("0 failures in 10 runs still allow a true rate near 26 percent", () => {
  near(upperBound(0, 10), 1 - 0.05 ** (1 / 10));
  assert.equal(percent(upperBound(0, 10)), "25.9%");
});

test("0 failures in 14 and in 5 runs follow the closed form 1 - 0.05^(1/n)", () => {
  near(upperBound(0, 14), 1 - 0.05 ** (1 / 14));
  near(upperBound(0, 5), 1 - 0.05 ** (1 / 5));
  assert.equal(percent(upperBound(0, 14)), "19.3%");
});

test("1 failure in 10 runs is the root of P(X <= 1) = 0.05", () => {
  const p = upperBound(1, 10);
  near((1 - p) ** 10 + 10 * p * (1 - p) ** 9, 0.05, 0.0001);
  assert.equal(percent(p), "39.4%");
});

test("the bound grows with the failures and shrinks with the runs", () => {
  const byFailures = [0, 1, 2, 3, 4, 5].map((failures) => upperBound(failures, 10));
  assert.deepEqual([...byFailures].sort((a, b) => a - b), byFailures);
  assert.ok(new Set(byFailures).size === byFailures.length);
  assert.ok(upperBound(0, 20) < upperBound(0, 10));
  assert.ok(upperBound(1, 20) < upperBound(1, 10));
});

test("all runs failed and no run at all give a bound of 100 percent", () => {
  assert.equal(upperBound(10, 10), 1);
  assert.equal(upperBound(0, 0), 1);
});

test("a count that cannot exist is refused", () => {
  assert.throws(() => upperBound(-1, 10), /failures/);
  assert.throws(() => upperBound(11, 10), /failures/);
  assert.throws(() => upperBound(1.5, 10), /failures/);
  assert.throws(() => upperBound(0, -2), /runs/);
});

test("a count prints its runs and its 95 percent upper bound", () => {
  assert.equal(formatCount({ failures: 0, runs: 10 }), "0 of 10 (95% upper bound 25.9%)");
  assert.equal(formatCount({ failures: 2, runs: 10 }), "2 of 10 (95% upper bound 50.7%)");
  assert.equal(formatCount({ failures: 0, runs: 0 }), "0 of 0 (95% upper bound 100.0%)");
});

test("the printed count never says proved", () => {
  for (const [failures, runs] of [[0, 10], [0, 14], [1, 5], [0, 0]]) assert.doesNotMatch(formatCount({ failures, runs }), /prov(?:e|ed|en)/i);
});
