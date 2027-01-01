import { existsSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { apply, assertMoved, plan, withLeases } from "./lib/move-world.mjs";

const TYPED = "github.com/Acme/Widgets";

function spelledBothWays(env) {
  for (const root of ["repos", "leases", "worktrees"]) {
    const alias = join(env.home, root, "github.com", "Acme");
    if (!existsSync(alias)) symlinkSync("acme", alias);
  }
}

test("a move whose old name is typed in another letter case moves the worktrees with the layer and the leases", async (t) => {
  const env = await withLeases(t);
  spelledBothWays(env);
  const id = await plan(env, { from: TYPED });
  assertMoved(env, await apply(env, id, { from: TYPED }), id);
});

test("a move whose old name is typed in another letter case and applied from inside a held worktree moves everything", async (t) => {
  const env = await withLeases(t);
  spelledBothWays(env);
  const id = await plan(env, { from: TYPED });
  assertMoved(env, await apply(env, id, { from: TYPED, cwd: join(env.home, "worktrees", "github.com", "acme", "widgets", "feat-abc-1") }), id);
});
