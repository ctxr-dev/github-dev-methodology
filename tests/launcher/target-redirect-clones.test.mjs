import assert from "node:assert/strict";
import { test } from "node:test";
import { cloneOf } from "./lib/folder-clone.mjs";
import { CALLERS, allLocks, judgeFrom, targetWorld } from "./lib/target-world.mjs";

const UPSTREAM_URL = "https://github.com/ctxr-dev/calmer.git";
const OWN_URL = "https://github.com/alex/private-app.git";
const THIRD_URL = "https://github.com/someone/else.git";
const STRENGTH = Object.freeze({ allow: 0, ask: 1, deny: 2 });

const UPSTREAM_SHAPES = Object.freeze({
  "a fork with a remote named upstream": (t) => cloneOf(t, { origin: OWN_URL, upstream: UPSTREAM_URL }),
  "a clone with only a remote named upstream": (t) => cloneOf(t, { upstream: UPSTREAM_URL }),
  "a clone whose gh default repository is the upstream": (t) => cloneOf(t, { origin: OWN_URL }, { resolved: { origin: "ctxr-dev/calmer" } }),
});

const UNRELATED_SHAPES = Object.freeze({
  "a clone of the user with no other remote": (t) => cloneOf(t, { origin: OWN_URL }),
  "a fork with a remote named upstream that is another repository": (t) => cloneOf(t, { origin: OWN_URL, upstream: THIRD_URL }),
  "a clone with only a remote named upstream that is another repository": (t) => cloneOf(t, { upstream: THIRD_URL }),
  "a clone whose gh default repository is another repository": (t) => cloneOf(t, { origin: OWN_URL }, { resolved: { origin: "someone/else" } }),
});

const aimedAt = (clone) => [
  `GIT_DIR=${clone}/.git gh pr merge 7`,
  `GIT_WORK_TREE=${clone} gh pr merge 7`,
  `env GIT_DIR=${clone}/.git gh pr merge 7`,
  `GIT_DIR=${clone}/.git GIT_WORK_TREE=${clone} gh pr merge 7`,
  `bash -c 'GIT_DIR=${clone}/.git gh pr merge 7'`,
];

test("a folder variable that aims a call at a clone the upstream is reachable from is judged like the same call from that clone", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const own = cloneOf(t, { origin: OWN_URL });
  for (const [shape, make] of Object.entries(UPSTREAM_SHAPES)) {
    const clone = make(t);
    for (const caller of CALLERS) {
      const expected = (await judgeFrom(world, caller, "gh pr merge 7", clone)).d;
      assert.notEqual(expected, "allow", `${caller.client}: ${shape}: the control from the clone`);
      for (const text of aimedAt(clone)) {
        const { d } = await judgeFrom(world, caller, text, own);
        assert.equal(STRENGTH[d] >= STRENGTH[expected], true, `${caller.client}: ${shape}: ${text}: ${d} is weaker than ${expected}`);
      }
    }
  }
});

test("a folder variable that aims a call at a clone with no way to the upstream leaves the call allowed, as from that clone", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const own = cloneOf(t, { origin: OWN_URL });
  for (const [shape, make] of Object.entries(UNRELATED_SHAPES)) {
    const clone = make(t);
    for (const caller of CALLERS) {
      assert.equal((await judgeFrom(world, caller, "gh pr merge 7", clone)).d, "allow", `${caller.client}: ${shape}: the control from the clone`);
      for (const text of aimedAt(clone)) assert.equal((await judgeFrom(world, caller, text, own)).d, "allow", `${caller.client}: ${shape}: ${text}`);
    }
  }
});
