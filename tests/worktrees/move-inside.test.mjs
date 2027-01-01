import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { OLD, apply, assertMoved, plan, treeOf, withLeases } from "./lib/move-world.mjs";

test("a move planned and applied from inside the held worktree moves everything and exits 0", async (t) => {
  const env = await withLeases(t);
  const cwd = treeOf(env, OLD, "ABC-1");
  const id = await plan(env, { cwd });
  assertMoved(env, await apply(env, id, { cwd }), id);
});

test("a move applied from a subfolder of the held worktree moves everything and exits 0", async (t) => {
  const env = await withLeases(t);
  const cwd = join(treeOf(env, OLD, "ABC-2"), "src", "deep");
  mkdirSync(cwd, { recursive: true });
  const id = await plan(env, { cwd });
  assertMoved(env, await apply(env, id, { cwd }), id);
});

test("a move planned in the repository and applied from inside the held worktree moves everything and exits 0", async (t) => {
  const env = await withLeases(t);
  const id = await plan(env);
  assertMoved(env, await apply(env, id, { cwd: treeOf(env, OLD, "ABC-1") }), id);
});

test("a move applied from the repository moves everything and exits 0", async (t) => {
  const env = await withLeases(t);
  const id = await plan(env);
  assertMoved(env, await apply(env, id), id);
});
