import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { answers } from "../../e2e/scenarios/lib/cli.mjs";
import { createWorld } from "../../e2e/scenarios/lib/world.mjs";
import { defaultWorktreesRoot, legacyWorktreesRoot, recordedWorktreesRoot } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";

test("a configured world records the visible worktrees root the way a terminal init does", (t) => {
  const world = createWorld(t);
  assert.equal(recordedWorktreesRoot(world.home), defaultWorktreesRoot(world.account));
  assert.notEqual(recordedWorktreesRoot(world.home), legacyWorktreesRoot(world.home));
  assert.equal(world.worktreesRoot, defaultWorktreesRoot(world.account));
});

test("a world that is not set up records no root and has no home to record it in", (t) => {
  const world = createWorld(t, { configured: false });
  assert.equal(recordedWorktreesRoot(world.home), null);
  assert.equal(world.worktreesRoot, legacyWorktreesRoot(world.home));
});

test("a working copy of a configured world lands under the recorded visible root, not in the home", (t) => {
  const world = createWorld(t);
  const repo = world.repo();
  assert.equal(world.calmer(["init", "--answers", answers()], { cwd: repo.dir }).status, 0);
  const made = world.calmer(["work", "ROOT-1", "--branch", "feat/root"], { cwd: repo.dir });
  assert.equal(made.status, 0, made.stderr);
  const visible = defaultWorktreesRoot(world.account);
  assert.ok(made.stdout.includes(join(visible, "github.com")), `the working copy sits under ${visible}: ${made.stdout}`);
  assert.ok(!made.stdout.includes(legacyWorktreesRoot(world.home)), "nothing sits in the legacy folder inside the home");
});
