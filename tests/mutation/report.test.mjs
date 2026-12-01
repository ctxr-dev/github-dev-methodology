import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { countsOf, exitCodeOf, formatReport, jsonReport } from "./lib/report.mjs";
import { FIXTURES } from "./helpers.mjs";

const result = (id, mutant, status, detail) => ({ id, mutant, family: "seeded", status, by: status === "killed" ? detail : "", reason: status === "killed" ? "" : detail });

const SEEDED = [
  result("m2-boundary", "M2", "killed", "tests/guard.test.mjs: the guard refuses ten"),
  result("m2-label", "M2", "killed", "tests/guard.test.mjs: labels a negative number"),
  result("m2-moved", "M2", "survived", '"labels zero as ok" ran in 1 test and none failed'.replace(/^/, "tests/guard.test.mjs: ")),
  result("m10-no-parse", "M10", "broken", "src/guard.mjs no longer parses: SyntaxError: Unexpected token"),
  result("m10-second", "M10", "killed", "tests/guard.test.mjs: the guard allows nine"),
  result("m31-hang", "M31", "broken", "timed out"),
];

test("the report of a seeded run is the hand-written golden text", () => {
  assert.equal(formatReport(SEEDED), readFileSync(join(FIXTURES, "report-seeded.txt"), "utf8"));
});

test("the counts are taken from the results and plan mutants are counted by id", () => {
  assert.deepEqual(countsOf(SEEDED), { total: 6, killed: 3, survived: 1, broken: 2, mutants: 3 });
  assert.deepEqual(countsOf([]), { total: 0, killed: 0, survived: 0, broken: 0, mutants: 0 });
});

test("a report with every row killed ends in a pass line and an empty table says it proved nothing", () => {
  const all = [result("a", "M1", "killed", "tests/a.test.mjs: x"), result("b", "M2", "killed", "tests/a.test.mjs: y")];
  const text = formatReport(all);
  assert.match(text, /^mutation report: 2 rows, 2 plan mutants\n/);
  assert.match(text, /killed 2, survived 0, broken 0\nOK: every mutant was killed by its named test\n$/);
  assert.equal(formatReport([]), "mutation report: 0 rows, 0 plan mutants\nFAILED: the table holds no mutant, so nothing was proven\n");
});

test("the exit code is 0 only when there is at least one row and every row is killed", () => {
  assert.equal(exitCodeOf(SEEDED), 1);
  assert.equal(exitCodeOf([result("a", "M1", "killed", "x")]), 0);
  assert.equal(exitCodeOf([]), 1);
  assert.equal(exitCodeOf([result("a", "M1", "killed", "x"), result("b", "M1", "survived", "y")]), 1);
  assert.equal(exitCodeOf([result("a", "M1", "broken", "z")]), 1);
});

test("the json report holds the counts that the gate reads and every row", () => {
  const json = jsonReport(SEEDED);
  assert.deepEqual({ total: json.total, failed: json.failed, skipped: json.skipped, killed: json.killed, survived: json.survived, broken: json.broken, mutants: json.mutants }, { total: 6, failed: 3, skipped: 0, killed: 3, survived: 1, broken: 2, mutants: 3 });
  assert.equal(json.rows.length, 6);
  assert.deepEqual(json.rows[2], { id: "m2-moved", mutant: "M2", family: "seeded", status: "survived", by: "", reason: 'tests/guard.test.mjs: "labels zero as ok" ran in 1 test and none failed' });
  assert.deepEqual(jsonReport([]), { total: 0, failed: 0, skipped: 0, killed: 0, survived: 0, broken: 0, mutants: 0, rows: [] });
});

test("the plan mutants are listed in numeric order", () => {
  const text = formatReport([result("a", "M10", "killed", "x"), result("b", "M9", "killed", "x"), result("c", "M100", "killed", "x")]);
  assert.match(text, /by plan mutant: M9 1 of 1 killed, M10 1 of 1 killed, M100 1 of 1 killed\n/);
});
