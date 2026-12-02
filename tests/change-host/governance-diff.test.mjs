import assert from "node:assert/strict";
import { test } from "node:test";
import { describeChange } from "../../plugins/calmer/skills/calmer/scripts/core/merge/governance-diff.mjs";

const BEFORE = { mergeMethods: ["merge", "squash"], deleteBranchOnMerge: false, autoMerge: true, requiredChecks: ["build", "lint"], issueTypes: ["Bug", "Task"], lockedLabels: ["scope:api|0e8a16|The API", "type:bug|d73a4a|Something is broken"] };
const changed = (patch) => describeChange(BEFORE, { ...BEFORE, ...patch });

test("inputs that are equal give an empty text", () => {
  assert.equal(describeChange(BEFORE, { ...BEFORE }), "");
});

test("a merge method that went away is shown with the list before and after", () => {
  assert.equal(changed({ mergeMethods: ["squash"] }), "merge methods: merge, squash -> squash");
});

test("a switch is shown as on or off", () => {
  assert.equal(changed({ autoMerge: false }), "auto-merge: on -> off");
  assert.equal(changed({ deleteBranchOnMerge: true }), "delete branch on merge: off -> on");
});

test("an empty list reads none", () => {
  assert.equal(changed({ requiredChecks: [] }), "required checks: build, lint -> none");
  assert.equal(describeChange({ ...BEFORE, requiredChecks: [] }, BEFORE), "required checks: none -> build, lint");
});

test("issue types are listed before and after", () => {
  assert.equal(changed({ issueTypes: ["Bug", "Epic", "Task"] }), "issue types: Bug, Task -> Bug, Epic, Task");
});

test("a locked label is shown by name as removed, added or changed, whatever its colour or text", () => {
  assert.equal(changed({ lockedLabels: ["scope:api|0e8a16|The API"] }), "locked labels: removed type:bug");
  assert.equal(changed({ lockedLabels: [...BEFORE.lockedLabels, "area:ui|ffffff|UI"] }), "locked labels: added area:ui");
  assert.equal(changed({ lockedLabels: ["scope:api|0e8a16|The API", "type:bug|000000|Something is broken"] }), "locked labels: changed type:bug");
  assert.equal(changed({ lockedLabels: ["type:bug|d73a4a|Another text", "area:ui|ffffff|UI"] }), "locked labels: removed scope:api, added area:ui, changed type:bug");
});

test("several changes follow the fixed order of the inputs and are joined by a semicolon", () => {
  assert.equal(changed({ lockedLabels: [], autoMerge: false, mergeMethods: ["rebase"] }), "merge methods: merge, squash -> rebase; auto-merge: on -> off; locked labels: removed scope:api, removed type:bug");
});

test("an input that the table does not know is named by its key", () => {
  assert.equal(describeChange({ ...BEFORE, retention: 1 }, { ...BEFORE, retention: 2 }), "retention changed");
});

test("a stored record with no inputs, or one that is not an object, gives an empty text so the caller can say it has no detail", () => {
  assert.equal(describeChange(undefined, BEFORE), "");
  assert.equal(describeChange([], BEFORE), "");
  assert.equal(describeChange({}, BEFORE), "");
});
