import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./lib/load.mjs";

const { LOCKED, checkLabels, applyFixes, archivedName } = await load("providers/github/labels.mjs");
const have = LOCKED.map((label) => ({ ...label }));
const ids = (result) => result.findings.map((entry) => entry.id);

test("the locked set is about eleven flags, each with a short plain description", () => {
  assert.equal(LOCKED.length, 11);
  for (const label of LOCKED) assert.ok(label.description.length > 0 && label.description.length <= 100, label.name);
});

test("a complete set has no finding and a missing locked label fails with a create fix", () => {
  assert.deepEqual(checkLabels({ labels: have, hasIssueTypes: true }).findings, []);
  const result = checkLabels({ labels: have.slice(1), hasIssueTypes: true });
  assert.deepEqual(ids(result), ["LB001"]);
  assert.equal(result.fixes[0].op, "create");
  assert.equal(result.fixes[0].label.name, LOCKED[0].name);
});

test("a label without a description or with a long one is reported", () => {
  const labels = [...have, { name: "area:core", color: "8B4FBC", description: "" }, { name: "area:ui", color: "8B4FBC", description: "x".repeat(101) }];
  assert.deepEqual(ids(checkLabels({ labels, hasIssueTypes: true })), ["LB002", "LB003"]);
});

test("replaced labels are archived by a rename and type labels only where issue types exist", () => {
  const labels = [...have, { name: "priority:high", color: "", description: "d" }, { name: "type:bug", color: "", description: "d" }];
  const withTypes = checkLabels({ labels, hasIssueTypes: true });
  assert.deepEqual(withTypes.fixes.map((fix) => fix.name), ["priority:high", "type:bug"]);
  assert.equal(withTypes.fixes[0].archived.new_name, archivedName("priority:high"));
  assert.deepEqual(checkLabels({ labels, hasIssueTypes: false }).fixes.map((fix) => fix.name), ["priority:high"]);
  assert.equal(checkLabels({ labels: [...have, { name: "archived:priority:high", color: "", description: "d" }], hasIssueTypes: true }).fixes.length, 0);
});

test("more than fifteen area labels warn", () => {
  const areas = Array.from({ length: 16 }, (_, index) => ({ name: `area:a${index}`, color: "", description: "d" }));
  assert.deepEqual(ids(checkLabels({ labels: [...have, ...areas], hasIssueTypes: true })), ["LB005"]);
});

test("applying the fixes creates and archives through the store and reports each failure", async () => {
  const calls = [];
  const store = {
    createLabel: async (label) => { calls.push(["create", label.name]); },
    archiveLabel: async (name) => {
      calls.push(["archive", name]);
      if (name === "bad") throw new Error("HTTP 422: nope\nsecond line");
    },
  };
  const result = await applyFixes(store, [{ op: "create", label: { name: "a" } }, { op: "archive", name: "ok", archived: {} }, { op: "archive", name: "bad", archived: {} }]);
  assert.deepEqual(calls, [["create", "a"], ["archive", "ok"], ["archive", "bad"]]);
  assert.deepEqual(result.done, ["created a", "archived ok"]);
  assert.deepEqual(result.failed, ["archive bad failed: HTTP 422: nope"]);
});
