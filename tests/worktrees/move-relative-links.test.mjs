import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { git as sh } from "./lib/env.mjs";
import { KEYS, OLD, apply, assertMoved, plan, treeOf, withLeases } from "./lib/move-world.mjs";

async function withRelativeLinks(t) {
  const env = await withLeases(t);
  sh(env.repo, "config", "worktree.useRelativePaths", "true");
  sh(env.repo, "worktree", "repair", ...KEYS.map((key) => treeOf(env, OLD, key)));
  for (const key of KEYS) assert.match(readFileSync(join(treeOf(env, OLD, key), ".git"), "utf8"), /^gitdir: \.\./);
  assert.match(readFileSync(join(env.repo, ".git", "worktrees", "feat-abc-1", "gitdir"), "utf8"), /^\.\./);
  return env;
}

test("a move of worktrees that git links by relative paths moves everything and exits 0", async (t) => {
  const env = await withRelativeLinks(t);
  const id = await plan(env);
  assertMoved(env, await apply(env, id), id);
});

test("a move of worktrees with relative links applied from inside one of them moves everything and exits 0", async (t) => {
  const env = await withRelativeLinks(t);
  const cwd = treeOf(env, OLD, "ABC-1");
  const id = await plan(env, { cwd });
  assertMoved(env, await apply(env, id, { cwd }), id);
});
