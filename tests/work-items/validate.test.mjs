import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { children, issue } from "./lib/issues.mjs";
import { SKILL, load } from "./lib/load.mjs";

const { validateIssues, treeFindings, upChain } = await load("providers/github/validate.mjs");
const { loadProfiles } = await load("core/registry/profiles.mjs");
const profiles = loadProfiles(join(SKILL, "assets", "profiles"));
const flow = profiles.get("flow");
const ids = (findings) => findings.map((entry) => entry.id);
const chain = (length) => Array.from({ length }, (_, index) => issue(index + 1, { parent: index === 0 ? null : index }));
const SIZES = flow.sizes.children;
const withSizes = (sized, depthCap, depthCapWithoutInitiative) => ({ ...flow, sizes: { ...flow.sizes, children: sized, depthCap, depthCapWithoutInitiative } });

test("children over the warn size warn and do not fail", () => {
  assert.deepEqual(ids(treeFindings({ issues: [issue(1), ...children(1, SIZES.warn)], root: 1, profile: flow }).findings), []);
  const over = treeFindings({ issues: [issue(1), ...children(1, SIZES.warn + 1)], root: 1, profile: flow });
  assert.deepEqual(over.findings.map((entry) => [entry.id, entry.severity]), [["TR001", "warn"]]);
});

test("children at the fail size fail and tell the author to link a successor epic with Relates-to", () => {
  const near = treeFindings({ issues: [issue(1), ...children(1, SIZES.fail - 1)], root: 1, profile: flow });
  assert.deepEqual(near.findings.map((entry) => entry.severity), ["warn"]);
  const at = treeFindings({ issues: [issue(1), ...children(1, SIZES.fail)], root: 1, profile: flow });
  assert.deepEqual(at.findings.map((entry) => [entry.id, entry.severity]), [["TR002", "fail"]]);
  assert.match(at.findings[0].fix, /link a successor epic with Relates-to/);
});

test("closed children count toward the sizes", () => {
  const closed = children(1, SIZES.fail).map((entry) => ({ ...entry, state: "CLOSED" }));
  assert.equal(treeFindings({ issues: [issue(1), ...closed], root: 1, profile: flow }).findings[0].id, "TR002");
});

test("the child sizes come from the profile and not from a built-in number", () => {
  const small = withSizes({ target: 1, warn: 2, fail: 4 }, 4, 3);
  assert.deepEqual(treeFindings({ issues: [issue(1), ...children(1, 2)], root: 1, profile: small }).findings, []);
  const warned = treeFindings({ issues: [issue(1), ...children(1, 3)], root: 1, profile: small });
  assert.deepEqual(ids(warned.findings), ["TR001"]);
  assert.match(warned.findings[0].fix, /about 1 children/);
  assert.deepEqual(ids(treeFindings({ issues: [issue(1), ...children(1, 4)], root: 1, profile: small }).findings), ["TR002"]);
});

test("a profile without an Initiative level caps depth at depthCapWithoutInitiative and one with it at depthCap", () => {
  for (const id of ["flow", "scrum", "solo", "oss-tracking"]) {
    const profile = profiles.get(id);
    assert.deepEqual(ids(treeFindings({ issues: chain(3), root: 1, profile }).findings), [], id);
    assert.deepEqual(ids(treeFindings({ issues: chain(4), root: 1, profile }).findings), ["TR003"], id);
  }
  const roadmap = profiles.get("initiative-roadmap");
  assert.deepEqual(ids(treeFindings({ issues: chain(4), root: 1, profile: roadmap }).findings), []);
  assert.deepEqual(ids(treeFindings({ issues: chain(5), root: 1, profile: roadmap }).findings), ["TR003"]);
  assert.match(treeFindings({ issues: chain(4), root: 1, profile: flow }).findings[0].message, /the flow profile allows at most 3/);
});

test("the depth caps come from the profile fields", () => {
  const tight = withSizes(SIZES, 2, 2);
  assert.deepEqual(ids(treeFindings({ issues: chain(3), root: 1, profile: tight }).findings), ["TR003"]);
  const wide = { ...withSizes(SIZES, 6, 5), levels: ["Initiative", "Epic", "Task"] };
  assert.deepEqual(ids(treeFindings({ issues: chain(6), root: 1, profile: wide }).findings), []);
  assert.deepEqual(ids(treeFindings({ issues: chain(7), root: 1, profile: wide }).findings), ["TR003"]);
});

test("a loop of parents fails and a missing root is a problem", () => {
  const loop = [issue(1, { parent: 2 }), issue(2, { parent: 1 })];
  assert.ok(ids(treeFindings({ issues: loop, root: 1, profile: flow }).findings).includes("TR004"));
  assert.match(treeFindings({ issues: [issue(1)], root: 9, profile: flow }).problem, /#9 was not found/);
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
