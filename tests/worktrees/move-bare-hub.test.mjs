import assert from "node:assert/strict";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { git as sh } from "./lib/env.mjs";
import { KEYS, NEW, OLD, apply, assertMoved, chainKeys, listed, plan, treeOf, withLeases } from "./lib/move-world.mjs";

function onBareHub(env) {
  const hub = join(env.base, "hub.git");
  sh(env.base, "clone", "-q", "--bare", env.bare, hub);
  sh(hub, "config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*");
  sh(hub, "fetch", "-q", "origin");
  sh(hub, "remote", "set-head", "origin", "main");
  sh(hub, "remote", "set-url", "origin", "https://github.com/acme/widgets.git");
  env.repo = join(env.base, "hub-checkout");
  sh(hub, "worktree", "add", "-q", env.repo, "main");
}

function onlyExplicitBareRepositories(t, env) {
  const file = join(env.base, "gitconfig");
  writeFileSync(file, "[safe]\n\tbareRepository = explicit\n");
  const before = process.env.GIT_CONFIG_GLOBAL;
  process.env.GIT_CONFIG_GLOBAL = file;
  t.after(() => {
    if (before === undefined) delete process.env.GIT_CONFIG_GLOBAL;
    else process.env.GIT_CONFIG_GLOBAL = before;
  });
}

for (const explicit of [false, true]) {
  test(`a move of a bare repository applied from inside a held worktree moves everything and exits 0 (safe.bareRepository ${explicit ? "explicit" : "unset"})`, async (t) => {
    const env = await withLeases(t, onBareHub);
    if (explicit) onlyExplicitBareRepositories(t, env);
    const cwd = treeOf(env, OLD, "ABC-1");
    const id = await plan(env, { cwd });
    assertMoved(env, await apply(env, id, { cwd }), id);
  });
}

test("a move of a bare repository under safe.bareRepository explicit forgets a worktree whose folder is gone and moves the rest", async (t) => {
  const env = await withLeases(t, onBareHub);
  onlyExplicitBareRepositories(t, env);
  rmSync(treeOf(env, OLD, "ABC-2"), { recursive: true });
  const cwd = treeOf(env, OLD, "ABC-1");
  const id = await plan(env, { cwd });
  const applied = await apply(env, id, { cwd });
  assert.equal(applied.code, 0, applied.text);
  assert.deepEqual([chainKeys(env, OLD), chainKeys(env, NEW)], [[], KEYS]);
  assert.equal(existsSync(join(treeOf(env, NEW, "ABC-1"), ".git")), true);
  assert.doesNotMatch(listed(env), /widgets\/feat-/);
});
