import assert from "node:assert/strict";
import test from "node:test";
import { children, issue } from "./lib/issues.mjs";
import { load } from "./lib/load.mjs";

const { validateIssues, treeFindings, upChain, SIZES } = await load("providers/github/validate.mjs");
const ids = (findings) => findings.map((entry) => entry.id);
const chain = (length) => Array.from({ length }, (_, index) => issue(index + 1, { parent: index === 0 ? null : index }));

test("children over the warn size warn and do not fail", () => {
  assert.deepEqual(ids(treeFindings({ issues: [issue(1), ...children(1, SIZES.warn)], root: 1 }).findings), []);
  const over = treeFindings({ issues: [issue(1), ...children(1, SIZES.warn + 1)], root: 1 });
  assert.deepEqual(over.findings.map((entry) => [entry.id, entry.severity]), [["TR001", "warn"]]);
});

test("children at the fail size fail and name the successor epic with Relates-to", () => {
  const near = treeFindings({ issues: [issue(1), ...children(1, SIZES.fail - 1)], root: 1 });
  assert.deepEqual(near.findings.map((entry) => entry.severity), ["warn"]);
  const at = treeFindings({ issues: [issue(1), ...children(1, SIZES.fail)], root: 1 });
  assert.deepEqual(at.findings.map((entry) => [entry.id, entry.severity]), [["TR002", "fail"]]);
  assert.match(at.findings[0].fix, /successor epic with Relates-to/);
});

test("closed children count toward the sizes", () => {
  const closed = children(1, SIZES.fail).map((entry) => ({ ...entry, state: "CLOSED" }));
  assert.equal(treeFindings({ issues: [issue(1), ...closed], root: 1 }).findings[0].id, "TR002");
});

test("levels follow the profile: flow accepts two or three and the default accepts four", () => {
  assert.deepEqual(ids(treeFindings({ issues: chain(2), root: 1, profile: "flow" }).findings), []);
  assert.deepEqual(ids(treeFindings({ issues: chain(3), root: 1, profile: "flow" }).findings), []);
  assert.deepEqual(ids(treeFindings({ issues: chain(4), root: 1, profile: "flow" }).findings), ["TR003"]);
  assert.deepEqual(ids(treeFindings({ issues: chain(4), root: 1, profile: "scrum" }).findings), []);
  assert.deepEqual(ids(treeFindings({ issues: chain(5), root: 1, profile: "scrum" }).findings), ["TR003"]);
});

test("a loop of parents fails and a missing root is a problem", () => {
  const loop = [issue(1, { parent: 2 }), issue(2, { parent: 1 })];
  assert.ok(ids(treeFindings({ issues: loop, root: 1 }).findings).includes("TR004"));
  assert.match(treeFindings({ issues: [issue(1)], root: 9 }).problem, /#9 was not found/);
});

test("the up walk prints the chain to the root and every open blocker on it", () => {
  const issues = [issue(1), issue(2, { parent: 1, blockers: [{ number: 7, state: "OPEN" }, { number: 8, state: "CLOSED" }] }), issue(3, { parent: 2 })];
  assert.deepEqual(upChain({ issues, number: 3 }), { found: true, chain: [3, 2, 1], blockers: [{ number: 2, blocker: 7 }] });
  assert.equal(upChain({ issues, number: 9 }).found, false);
  const loop = upChain({ issues: [issue(1, { parent: 2 }), issue(2, { parent: 1 })], number: 1 });
  assert.deepEqual(loop.chain, [1, 2]);
});

test("after a profile switch only new or touched issues are checked and legacy trees are listed", () => {
  const stale = "2025-01-01T00:00:00Z";
  const bad = { body: "no sections", updatedAt: stale };
  const issues = [issue(1, bad), issue(2, { ...bad, parent: 1 }), issue(3, { ...bad, updatedAt: "2026-06-01T00:00:00Z" }), issue(4, bad)];
  const result = validateIssues({ issues, since: "2026-01-01", touched: new Set([4]) });
  assert.deepEqual(result.legacy, [{ root: 1, count: 2 }]);
  assert.equal(result.checked, 2);
  assert.deepEqual([...new Set(result.findings.filter((entry) => entry.severity === "fail").map((entry) => entry.number))].sort(), [3, 4]);
});

test("--touched alone checks only the named issues", () => {
  const issues = [issue(1, { body: "x" }), issue(2, { body: "x" })];
  assert.equal(validateIssues({ issues, touched: new Set([2]) }).checked, 1);
  assert.equal(validateIssues({ issues }).checked, 2);
});

test("the readiness mode decides whether a low score fails or warns, and epics skip it", () => {
  const weak = issue(1, { body: "## Acceptance\n- [ ] `npm test` -> exit 0\n- [ ] UNCHANGED: `npm test` -> green on base\n", kind: "chore" });
  const severities = (mode) => new Set(validateIssues({ issues: [weak], mode }).findings.filter((entry) => entry.id.startsWith("R")).map((entry) => entry.severity));
  assert.deepEqual([...severities("block")], ["fail"]);
  assert.deepEqual([...severities("warn")], ["warn"]);
  assert.deepEqual([...severities("ask")], ["warn"]);
  assert.equal(validateIssues({ issues: [{ ...weak, kind: "epic" }], mode: "block" }).findings.length, 0);
});

test("a missing milestone is never a finding and an hostile body is only read", () => {
  const result = validateIssues({ issues: [issue(1, { body: `${"#".repeat(70000)}` })] });
  assert.deepEqual(ids(result.findings.filter((entry) => entry.severity === "fail")), ["AC000"]);
  assert.ok(result.findings.every((entry) => !/milestone/i.test(entry.message)));
});
