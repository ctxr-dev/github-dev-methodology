import assert from "node:assert/strict";
import { test } from "node:test";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/work-items.mjs";

const portsOf = (kind, workItems) => ({ resolution: kind === undefined ? undefined : { tracker: { kind } }, ...(workItems === undefined ? {} : { workItems }) });

test("doctorChecks says that no issue is read when the tracker is not github, or unknown", () => {
  assert.deepEqual(doctorChecks(portsOf("none")), [{ id: "work-items", level: "ok", message: "the tracker is none: no issue is read or written here" }]);
  assert.deepEqual(doctorChecks(portsOf(undefined)), [{ id: "work-items", level: "ok", message: "the tracker is none: no issue is read or written here" }]);
  assert.deepEqual(doctorChecks({}), [{ id: "work-items", level: "ok", message: "the tracker is none: no issue is read or written here" }]);
});

test("doctorChecks warns when the tracker is github and no work-item store is there", () => {
  const expected = [{ id: "work-items", level: "warn", message: "the tracker is github but no work-item store is available, so plan sync and validate are off here" }];
  assert.deepEqual(doctorChecks(portsOf("github")), expected);
  assert.deepEqual(doctorChecks(portsOf("github", null)), expected);
});

test("doctorChecks is ok when the tracker is github and a store is available", () => {
  assert.deepEqual(doctorChecks(portsOf("github", {})), [{ id: "work-items", level: "ok", message: "the GitHub work-item store is available" }]);
});
