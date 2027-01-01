import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { git as sh } from "./lib/env.mjs";
import { KEYS, NEW, OLD, apply, assertMoved, assertNothingMoved, chainKeys, listed, plan, treeOf, withLeases } from "./lib/move-world.mjs";

const emptied = (path) => {
  rmSync(path, { recursive: true });
  mkdirSync(path);
};

const BREAKS = {
  "its .git file is removed": (path) => rmSync(join(path, ".git")),
  "its folder is replaced by an empty folder": emptied,
  "its .git file points at a folder that is not a repository": (path) => writeFileSync(join(path, ".git"), "gitdir: /nonexistent/elsewhere\n"),
  "its folder is replaced by a file": (path) => {
    rmSync(path, { recursive: true });
    writeFileSync(path, "x\n");
  },
  "its .git file points at the folder of another worktree": (path, env) => writeFileSync(join(path, ".git"), readFileSync(join(treeOf(env, OLD, "ABC-1"), ".git"))),
  "its folder is a worktree of another clone": (path, env) => {
    rmSync(path, { recursive: true });
    sh(env.base, "clone", "-q", env.bare, "other");
    sh(join(env.base, "other"), "worktree", "add", "--detach", path);
  },
};

const REFUSAL = (path) => new RegExp(`${path} is listed as a worktree of this repository, but its folder is not linked to it any more: restore the folder or remove it, then run this again`);

for (const [name, breakIt] of Object.entries(BREAKS)) {
  test(`a held worktree whose folder is not linked to git (${name}) stops the whole move before anything moves`, async (t) => {
    const env = await withLeases(t);
    const broken = treeOf(env, OLD, "ABC-2");
    breakIt(broken, env);
    const refused = await apply(env, await plan(env));
    assert.equal(refused.code, 5, refused.text);
    assert.match(refused.text, REFUSAL(broken));
    assert.doesNotMatch(refused.text, /git could not move/);
    assertNothingMoved(env);
  });
}

test("the same preview moves everything once the .git file of the broken worktree is back", async (t) => {
  const env = await withLeases(t);
  const broken = treeOf(env, OLD, "ABC-2");
  const bytes = readFileSync(join(broken, ".git"));
  rmSync(join(broken, ".git"));
  const id = await plan(env);
  assert.equal((await apply(env, id)).code, 5);
  writeFileSync(join(broken, ".git"), bytes);
  assertMoved(env, await apply(env, id), id);
});

test("the same preview moves everything once the broken folder is removed, and git forgets its entry", async (t) => {
  const env = await withLeases(t);
  emptied(treeOf(env, OLD, "ABC-2"));
  const id = await plan(env);
  assert.equal((await apply(env, id)).code, 5);
  rmSync(treeOf(env, OLD, "ABC-2"), { recursive: true });
  const applied = await apply(env, id);
  assert.equal(applied.code, 0, applied.text);
  assert.deepEqual([chainKeys(env, OLD), chainKeys(env, NEW)], [[], KEYS]);
  assert.equal(existsSync(join(treeOf(env, NEW, "ABC-1"), ".git")), true);
  assert.doesNotMatch(listed(env), /widgets/);
});
