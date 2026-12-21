import assert from "node:assert/strict";
import { test } from "node:test";
import { redirectsOf } from "../../plugins/calmer/skills/calmer/scripts/clients/call-target.mjs";

const read = (text) => redirectsOf(text, "/work/own");

test("a call names the folders of its git variables and flags, resolved from the folder of the session, with a .git folder read as the folder that holds it", () => {
  assert.deepEqual(read("GIT_DIR=/a/.git gh pr merge 7"), { dirs: ["/a"], repos: [], unresolved: false });
  assert.deepEqual(read("GIT_DIR=/a/gitdir gh pr merge 7"), { dirs: ["/a/gitdir"], repos: [], unresolved: false });
  assert.deepEqual(read(`GIT_WORK_TREE="/b c" GIT_COMMON_DIR='../d' gh pr merge 7`), { dirs: ["/b c", "/work/d"], repos: [], unresolved: false });
  assert.deepEqual(read("git --git-dir=/a/.git --work-tree /b commit -m x"), { dirs: ["/a", "/b"], repos: [], unresolved: false });
  assert.deepEqual(read("bash -c 'export GIT_DIR=x/.git; env GIT_DIR=x/.git gh pr merge 7'"), { dirs: ["/work/own/x"], repos: [], unresolved: false });
});

test("a call names the repository of its repository variable, before any wrapper", () => {
  assert.deepEqual(read("GH_REPO=ctxr-dev/calmer nohup gh pr merge 7"), { dirs: [], repos: ["ctxr-dev/calmer"], unresolved: false });
  assert.deepEqual(read(`env GH_REPO="github.com/o/r" gh pr merge 7`), { dirs: [], repos: ["github.com/o/r"], unresolved: false });
});

test("a value that the shell builds, a value that is empty and a variable that changes what git reads are unresolved", () => {
  for (const text of ['GIT_DIR="$D" gh pr merge 7', "GIT_WORK_TREE=$(pwd) gh pr merge 7", "GIT_DIR= gh pr merge 7", "GIT_DIR=~/x gh pr merge 7", "GH_REPO=$R gh pr merge 7", "GIT_CONFIG_COUNT=1 gh pr merge 7", "GIT_CONFIG_GLOBAL=/x gh pr merge 7", "GIT_CONFIG_PARAMETERS=x gh pr merge 7", "HOME=/x gh pr merge 7", "XDG_CONFIG_HOME=/x gh pr merge 7", "GIT_CONFIG_KEY_0=a gh pr merge 7", "git --git-dir"]) {
    assert.equal(read(text).unresolved, true, text);
  }
});

test("a call without such a variable, a name that only ends like one and a text that is not a call read as no redirect", () => {
  const none = { dirs: [], repos: [], unresolved: false };
  for (const text of ["gh pr merge 7", "MY_GIT_DIR=/a gh pr merge 7", "gh pr merge 7 --body GIT_DIR", "echo https://x/?GIT_DIR=/a", "env -u GIT_DIR gh pr merge 7"]) assert.deepEqual(read(text), none, text);
  for (const text of [null, undefined, 7, ""]) assert.deepEqual(read(text), none);
});

test("a long call is read like a short one, so a padded call is neither held for its length nor let through", () => {
  for (const length of [20000, 60000]) {
    const padding = "x".repeat(length);
    assert.deepEqual(read(`GIT_DIR=/a/.git gh pr merge 7 ${padding}`), { dirs: ["/a"], repos: [], unresolved: false }, `${length}`);
    assert.deepEqual(read(`gh pr merge 7 ${padding}`), { dirs: [], repos: [], unresolved: false }, `${length}`);
    assert.equal(read(`GIT_DIR="$D" gh pr merge 7 ${padding}`).unresolved, true, `${length}`);
  }
});

test("a call that the reader cannot read to the end holds its target: a run that trips the scan budget, a nest beyond the depth limit and an unbalanced quote", () => {
  const nest = `${"$(echo ".repeat(40)}x${")".repeat(40)}`;
  for (const tail of [`echo ${"(".repeat(8000)}`, `echo ${nest}`, "echo 'x"]) {
    assert.equal(read(`GIT_DIR=/a/.git gh pr merge 7; ${tail}`).unresolved, true, tail.slice(0, 30));
  }
  assert.deepEqual(read("GIT_DIR=/a/.git gh pr merge 7; echo $(echo x)"), { dirs: ["/a"], repos: [], unresolved: false });
});
