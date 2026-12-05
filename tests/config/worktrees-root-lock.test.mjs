import assert from "node:assert/strict";
import { existsSync, realpathSync, symlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/config.mjs";
import { NEEDS_YOU } from "../../plugins/calmer/skills/calmer/scripts/core/config/cmd-guard.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { loadRegistry } from "../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { SKILL_DIR, fakeExec, globalFile, read, tmpDir, world } from "./lib/world.mjs";

const KEY = "worktrees.root";
const registry = loadRegistry(join(SKILL_DIR, "assets/registry"));
const underClient = (ctx, ancestor) => ({ ...ctx, exec: fakeExec({ ancestor }), isTerminal: false });

test("D852: a terminal user previews and applies a new worktrees root, and the real path is stored", async (t) => {
  const ctx = world(t, { registry });
  const target = tmpDir(t, "wt-target-");
  const preview = await run(["set", "--scope", "global", KEY, target], ctx);
  assert.equal(preview.exit, EXIT.needsUser);
  assert.equal(existsSync(globalFile(ctx.home)), false);
  const applied = await run(["set", "--apply", preview.data.preview.id], ctx);
  assert.equal(applied.exit, EXIT.ok);
  assert.equal(read(globalFile(ctx.home)).set[KEY], realpathSync(target));
});

test("D852: under a client the worktrees root can be neither previewed nor removed, whatever the client", async (t) => {
  for (const ancestor of ["claude", "codex", "omp", "unknown"]) {
    const ctx = underClient(world(t, { registry }), ancestor);
    for (const args of [["set", "--scope", "global", KEY, "/somewhere/else"], ["unset", "--scope", "global", KEY]]) {
      const result = await run(args, ctx);
      assert.deepEqual([result.exit, result.lines], [EXIT.error, [NEEDS_YOU]], `${ancestor} ${args[0]}`);
    }
    assert.equal(existsSync(globalFile(ctx.home)), false);
  }
});

test("D852: without a terminal the worktrees root is refused even when no client is above", async (t) => {
  const ctx = { ...world(t, { registry }), isTerminal: false };
  assert.deepEqual((await run(["set", "--scope", "global", KEY, "/somewhere/else"], ctx)).lines, [NEEDS_YOU]);
  assert.deepEqual((await run(["unset", "--scope", "global", KEY], ctx)).lines, [NEEDS_YOU]);
});

test("D852: a preview that the user made in a terminal cannot be applied from under a client", async (t) => {
  const ctx = world(t, { registry });
  const preview = await run(["set", "--scope", "global", KEY, tmpDir(t, "wt-target-")], ctx);
  const refused = await run(["set", "--apply", preview.data.preview.id], underClient(ctx, "claude"));
  assert.deepEqual([refused.exit, refused.lines], [EXIT.error, [NEEDS_YOU]]);
  assert.equal(existsSync(globalFile(ctx.home)), false);
});

test("D852: a relative worktrees root is a usage error and nothing is stored", async (t) => {
  const ctx = world(t, { registry });
  assert.equal((await run(["set", "--scope", "global", KEY, "relative/wt"], ctx)).exit, EXIT.usage);
  assert.equal(existsSync(globalFile(ctx.home)), false);
});

test("D852: the worktrees root lives only on the global layer", async (t) => {
  const ctx = world(t, { registry });
  for (const scope of ["org", "repo"]) assert.equal((await run(["set", "--scope", scope, KEY, "/abs/wt"], ctx)).exit, EXIT.usage, scope);
});

test("D895: a worktrees root that is the Calmer home, lies inside it or holds it is refused and nothing is stored", async (t) => {
  const ctx = world(t, { registry });
  for (const target of [ctx.home, join(ctx.home, "work"), join(ctx.home, "leases"), dirname(ctx.home)]) {
    const result = await run(["set", "--scope", "global", KEY, target], ctx);
    assert.equal(result.exit, EXIT.usage, target);
    assert.match(result.lines.join("\n"), new RegExp(`${KEY} must not overlap the Calmer home ${ctx.home}`), target);
    assert.equal(existsSync(globalFile(ctx.home)), false, target);
    assert.equal(existsSync(join(ctx.home, "previews")), false, target);
  }
});

test("D895: a link into the Calmer home cannot hide an overlapping worktrees root", async (t) => {
  const ctx = world(t, { registry });
  const holder = tmpDir(t, "wt-link-");
  const link = join(holder, "into-home");
  symlinkSync(ctx.home, link);
  const result = await run(["set", "--scope", "global", KEY, join(link, "work")], ctx);
  assert.equal(result.exit, EXIT.usage);
  assert.equal(existsSync(globalFile(ctx.home)), false);
});

test("D895: the legacy worktrees folder of the Calmer home and a folder beside the home are valid roots", async (t) => {
  const ctx = world(t, { registry });
  for (const target of [join(ctx.home, "worktrees"), `${ctx.home}-work`]) {
    const preview = await run(["set", "--scope", "global", KEY, target], ctx);
    assert.equal(preview.exit, EXIT.needsUser, target);
    assert.equal(preview.data.preview.touches[0].to, target);
  }
});
