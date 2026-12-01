import assert from "node:assert/strict";
import { test } from "node:test";
import { LOCK_KEYS, isActive, unsetRepoLock } from "../../plugins/calmer/skills/calmer/scripts/core/config/activation.mjs";
import { GLOBAL_STAMP, ORG_STAMP, REPO_STAMP, layerDoc } from "./lib/world.mjs";

test("a repository is set up only when its own layer says active true", () => {
  assert.equal(isActive(undefined), false);
  assert.equal(isActive(layerDoc(REPO_STAMP, {}, { active: false })), false);
  assert.equal(isActive(layerDoc(REPO_STAMP, {}, { active: true })), true);
  assert.equal(isActive(layerDoc(REPO_STAMP, {})), false);
});

test("the four locks that reach a repository that is not set up are named", () => {
  assert.deepEqual([...LOCK_KEYS], ["permissions.merge", "permissions.auto_merge", "permissions.push", "permissions.pr"]);
});

test("no global entry means silence", () => {
  for (const key of LOCK_KEYS) assert.deepEqual(unsetRepoLock(undefined, key), { enforced: false });
  assert.deepEqual(unsetRepoLock(layerDoc(GLOBAL_STAMP, {}), "permissions.merge"), { enforced: false });
});

test("a scoped global entry asks, ask asks and never denies", () => {
  assert.deepEqual(unsetRepoLock(layerDoc(GLOBAL_STAMP, { "permissions.merge": "scoped" }), "permissions.merge"), { enforced: true, value: "ask" });
  assert.deepEqual(unsetRepoLock(layerDoc(GLOBAL_STAMP, { "permissions.push": "ask" }), "permissions.push"), { enforced: true, value: "ask" });
  assert.deepEqual(unsetRepoLock(layerDoc(GLOBAL_STAMP, { "permissions.pr": "never" }), "permissions.pr"), { enforced: true, value: "never" });
});

test("an organization layer and a built-in default never reach such a repository", () => {
  assert.deepEqual(unsetRepoLock(layerDoc(ORG_STAMP, { "permissions.merge": "never" }), "permissions.merge"), { enforced: false });
  assert.deepEqual(unsetRepoLock(layerDoc(REPO_STAMP, { "permissions.merge": "never" }, { active: true }), "permissions.merge"), { enforced: false });
});

test("a value that is not a lock answer is not enforced and a key that is not a lock key is refused", () => {
  assert.deepEqual(unsetRepoLock(layerDoc(GLOBAL_STAMP, { "permissions.merge": "always" }), "permissions.merge"), { enforced: false });
  assert.throws(() => unsetRepoLock(layerDoc(GLOBAL_STAMP, {}), "permissions.commit"), /permissions\.commit/);
});
