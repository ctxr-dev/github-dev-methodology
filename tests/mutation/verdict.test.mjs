import assert from "node:assert/strict";
import { test } from "node:test";
import { parseJunit } from "./lib/junit.mjs";
import { pristineProblems, verdictOf } from "./lib/verdict.mjs";

const DIR = "/work/tree";

function reportOf(entries) {
  const body = entries.map(({ file, name, classname = "test", failed = false, skipped = false, crash = false }) => {
    const attributes = `name="${crash ? file : name}" time="0.1" classname="${classname}" file="${DIR}/${file}"`;
    if (failed || crash) return `<testcase ${attributes} failure="boom"><failure type="testCodeFailure" message="boom">stack</failure></testcase>`;
    return skipped ? `<testcase ${attributes}><skipped type="skipped" message="later"/></testcase>` : `<testcase ${attributes}/>`;
  });
  return `<testsuites>${body.join("")}</testsuites>`;
}

const run = (entries, extra = {}) => ({ status: entries.some((entry) => entry.failed || entry.crash) ? 1 : 0, signal: null, timedOut: false, hasReport: true, cases: parseJunit(reportOf(entries)), output: "", ...extra });
const row = (extra = {}) => ({ id: "m1", killedBy: [{ file: "tests/a.test.mjs", test: "guard holds" }], ...extra });
const a = (name, extra = {}) => ({ file: "tests/a.test.mjs", name, ...extra });

test("a failing named test kills the mutant and the full name of the test is given", () => {
  const entries = [a("fine"), a("the guard holds when the input is empty", { failed: true })];
  assert.deepEqual(verdictOf(row(), run(entries), DIR), { status: "killed", by: "tests/a.test.mjs: the guard holds when the input is empty", reason: "" });
});

test("a suite name is part of the name that a row matches and that the report shows", () => {
  const entries = [a("inner case", { classname: "guard holds", failed: true })];
  assert.equal(verdictOf(row(), run(entries), DIR).by, "tests/a.test.mjs: guard holds > inner case");
});

test("a named test that passes makes the mutant survive and the reason counts what ran", () => {
  const entries = [a("the guard holds once"), a("the guard holds twice"), a("another test", { failed: true })];
  const verdict = verdictOf(row({ killedBy: [{ file: "tests/a.test.mjs", test: "guard holds" }] }), run(entries.slice(0, 2)), DIR);
  assert.deepEqual(verdict, { status: "survived", by: "", reason: 'tests/a.test.mjs: "guard holds" ran in 2 tests and none failed' });
  assert.equal(entries.length, 3);
});

test("another test of the file that fails does not kill a row whose named test passes: the row is broken", () => {
  const entries = [a("the guard holds"), a("an unrelated check", { failed: true })];
  const verdict = verdictOf(row(), run(entries), DIR);
  assert.equal(verdict.status, "broken");
  assert.match(verdict.reason, /the named test passes and another test fails: tests\/a\.test\.mjs: an unrelated check/);
});

test("a named test that is not in the file, or that was skipped, is a broken row and never a survivor", () => {
  const missing = verdictOf(row(), run([a("something else")]), DIR);
  assert.equal(missing.status, "broken");
  assert.match(missing.reason, /no test of tests\/a\.test\.mjs has "guard holds" in its name/);
  const skipped = verdictOf(row(), run([a("the guard holds", { skipped: true })]), DIR);
  assert.equal(skipped.status, "broken");
  assert.match(skipped.reason, /no test of tests\/a\.test\.mjs has "guard holds" in its name/);
});

test("a file that only crashed is not a kill", () => {
  const verdict = verdictOf(row(), run([{ file: "tests/a.test.mjs", crash: true }]), DIR);
  assert.equal(verdict.status, "broken");
  assert.match(verdict.reason, /only crashed: tests\/a\.test\.mjs/);
});

test("a crash in one file beside a failing named test in another is a kill by the named test", () => {
  const entries = [{ file: "tests/b.test.mjs", crash: true }, a("the guard holds", { failed: true })];
  const killers = [{ file: "tests/a.test.mjs", test: "guard holds" }, { file: "tests/b.test.mjs", test: "other" }];
  assert.equal(verdictOf(row({ killedBy: killers }), run(entries), DIR).status, "killed");
});

test("with two named tests one failing is enough, and the survivor reason names both when none fails", () => {
  const killers = [{ file: "tests/a.test.mjs", test: "first" }, { file: "tests/b.test.mjs", test: "second" }];
  const one = [a("first check", { failed: true }), { file: "tests/b.test.mjs", name: "second check" }];
  assert.equal(verdictOf(row({ killedBy: killers }), run(one), DIR).by, "tests/a.test.mjs: first check");
  const none = [a("first check"), { file: "tests/b.test.mjs", name: "second check" }];
  assert.equal(verdictOf(row({ killedBy: killers }), run(none), DIR).reason, 'tests/a.test.mjs: "first" ran in 1 test and none failed; tests/b.test.mjs: "second" ran in 1 test and none failed');
});

test("a timeout, a missing report and a non-zero exit with no failing test are each a broken row", () => {
  assert.match(verdictOf(row(), run([], { timedOut: true, status: null }), DIR).reason, /timed out/);
  assert.match(verdictOf(row(), run([], { hasReport: false, output: "boom\nmore" }), DIR).reason, /wrote no report: boom/);
  const odd = verdictOf(row(), run([a("the guard holds")], { status: 1 }), DIR);
  assert.equal(odd.status, "broken");
  assert.match(odd.reason, /exit status 1 with no failing test/);
});

test("a failing test of a file that the row does not name is not read as a kill and the named test still survives", () => {
  const entries = [a("the guard holds"), { file: "tests/z.test.mjs", name: "noise", failed: true }];
  assert.equal(verdictOf(row(), run(entries), DIR).status, "survived");
});

test("the untouched tree is cleared row by row: a crash, a missing test and a failing test are each named", () => {
  const entries = [
    a("the guard holds"),
    { file: "tests/red.test.mjs", name: "named case", failed: true },
    { file: "tests/crash.test.mjs", crash: true },
    { file: "tests/other.test.mjs", name: "an unrelated case" },
  ];
  const rows = [
    row({ id: "ok" }),
    row({ id: "red", killedBy: [{ file: "tests/red.test.mjs", test: "named case" }] }),
    row({ id: "crash", killedBy: [{ file: "tests/crash.test.mjs", test: "x" }] }),
    row({ id: "gone", killedBy: [{ file: "tests/other.test.mjs", test: "renamed away" }] }),
  ];
  const problems = pristineProblems(rows, run(entries), DIR);
  assert.equal(problems.has("ok"), false);
  assert.equal(problems.get("red"), 'the named test "named case" already fails on the untouched tree: tests/red.test.mjs');
  assert.equal(problems.get("crash"), "tests/crash.test.mjs does not load on the untouched tree");
  assert.equal(problems.get("gone"), 'no test of tests/other.test.mjs has "renamed away" in its name on the untouched tree');
});

test("a timeout or a missing report on the untouched tree names every row", () => {
  const rows = [row({ id: "one" }), row({ id: "two" })];
  assert.deepEqual([...pristineProblems(rows, run([], { timedOut: true }), DIR).values()], ["timed out on the untouched tree", "timed out on the untouched tree"]);
  assert.deepEqual([...pristineProblems(rows, run([], { hasReport: false }), DIR).values()], ["wrote no report on the untouched tree", "wrote no report on the untouched tree"]);
});
