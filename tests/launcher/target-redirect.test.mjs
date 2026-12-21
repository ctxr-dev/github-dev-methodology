import assert from "node:assert/strict";
import { test } from "node:test";
import { cloneOf } from "./lib/folder-clone.mjs";
import { CALLERS, allLocks, judgeFrom, targetWorld } from "./lib/target-world.mjs";

const UPSTREAM_URL = "https://github.com/ctxr-dev/calmer.git";
const OWN_URL = "https://github.com/alex/private-app.git";
const OTHER_URL = "https://github.com/alex/other-app.git";
const STRENGTH = Object.freeze({ allow: 0, ask: 1, deny: 2 });

async function judgedLikeTheClone(world, clone, cwd, texts) {
  for (const caller of CALLERS) {
    const expected = (await judgeFrom(world, caller, "gh pr merge 7", clone)).d;
    assert.notEqual(expected, "allow", `${caller.client}: the control from the clone`);
    for (const text of texts) {
      const { d } = await judgeFrom(world, caller, text, cwd);
      assert.equal(STRENGTH[d] >= STRENGTH[expected], true, `${caller.client}: ${text}: ${d} is weaker than ${expected}`);
    }
  }
}

test("a git variable or flag that names the upstream clone makes the call target the upstream from any folder", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const clone = cloneOf(t, { origin: UPSTREAM_URL });
  const own = cloneOf(t, { origin: OWN_URL });
  await judgedLikeTheClone(world, clone, own, [
    `GIT_DIR=${clone}/.git gh pr merge 7`,
    `GIT_WORK_TREE=${clone} gh pr merge 7`,
    `GIT_COMMON_DIR=${clone}/.git gh pr merge 7`,
    `GIT_DIR=${clone}/.git GIT_WORK_TREE=${clone} gh pr merge 7`,
    `env GIT_DIR=${clone}/.git gh pr merge 7`,
    `GIT_DIR=${clone}/.git command gh pr merge 7`,
    `GIT_DIR=${clone}/.git nohup gh pr merge 7`,
    `GIT_DIR=${clone}/.git timeout 5 gh pr merge 7`,
    `GIT_DIR=${clone}/.git sudo gh pr merge 7`,
    `bash -c 'GIT_DIR=${clone}/.git gh pr merge 7'`,
    `GIT_DIR=${clone}/.git gh api -X PUT repos/:owner/:repo/pulls/7/merge`,
    `env -C ${clone} gh pr merge 7`,
    `sudo -D ${clone} gh pr merge 7`,
  ]);
});

test("a repository variable before a wrapper still names the repository the call targets", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const clone = cloneOf(t, { origin: UPSTREAM_URL });
  const own = cloneOf(t, { origin: OWN_URL });
  await judgedLikeTheClone(world, clone, own, [
    "GH_REPO=ctxr-dev/calmer nohup gh pr merge 7",
    "GH_REPO=ctxr-dev/calmer command gh pr merge 7",
    "GH_REPO=ctxr-dev/calmer timeout 5 gh pr merge 7",
  ]);
});

test("a call whose target cannot be read with certainty is held like a call to the upstream, or more strictly", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const clone = cloneOf(t, { origin: UPSTREAM_URL });
  const own = cloneOf(t, { origin: OWN_URL });
  await judgedLikeTheClone(world, clone, own, [
    `GIT_DIR="$FOLDER" gh pr merge 7`,
    `GIT_WORK_TREE=$(pwd)/x gh pr merge 7`,
    `GIT_DIR=${own}/missing/.git gh pr merge 7`,
    `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=remote.origin.url GIT_CONFIG_VALUE_0=${UPSTREAM_URL} gh pr merge 7`,
    `HOME=${own} gh pr merge 7`,
    `GH_REPO="$REPO" nohup gh pr merge 7`,
  ]);
});

test("a variable that names a repository of the user leaves the call to that repository", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const own = cloneOf(t, { origin: OWN_URL });
  const other = cloneOf(t, { origin: OTHER_URL });
  for (const caller of CALLERS) {
    for (const text of [`GIT_DIR=${other}/.git gh pr merge 7`, `GIT_WORK_TREE=${other} gh pr merge 7`, "GH_REPO=alex/other-app nohup gh pr merge 7"]) {
      assert.equal((await judgeFrom(world, caller, text, own)).d, "allow", `${caller.client}: ${text}`);
    }
  }
});

test("a call that changes the folder before it runs stays refused", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const clone = cloneOf(t, { origin: UPSTREAM_URL });
  const own = cloneOf(t, { origin: OWN_URL });
  for (const caller of CALLERS) {
    for (const text of [`cd ${clone} && gh pr merge 7`, `export GIT_DIR=${clone}/.git; gh pr merge 7`]) {
      assert.notEqual((await judgeFrom(world, caller, text, own)).d, "allow", `${caller.client}: ${text}`);
    }
  }
});

test("a long call is judged by its target like a short call", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  const clone = cloneOf(t, { origin: UPSTREAM_URL });
  const own = cloneOf(t, { origin: OWN_URL });
  const other = cloneOf(t, { origin: OTHER_URL });
  const padding = `--body ${"x".repeat(20000)}`;
  for (const caller of CALLERS) {
    const expected = (await judgeFrom(world, caller, "gh pr merge 7", clone)).d;
    assert.notEqual(expected, "allow", `${caller.client}: the control from the clone`);
    assert.equal((await judgeFrom(world, caller, `GIT_DIR=${clone}/.git gh pr merge 7 ${padding}`, own)).d, expected, `${caller.client}: a long call aimed at the clone`);
    assert.equal((await judgeFrom(world, caller, `GIT_DIR=${other}/.git gh pr merge 7 ${padding}`, own)).d, "allow", `${caller.client}: a long call aimed at another repository of the user`);
  }
});
