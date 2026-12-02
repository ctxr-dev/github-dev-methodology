import assert from "node:assert/strict";
import { existsSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { ok } from "../scenarios/lib/cli.mjs";
import { postedTexts } from "./lib/calls.mjs";
import { applyPreview, commitFix, enter, previewIssue, previewPull, startFix } from "./lib/flow.mjs";
import { assertHomeBeforeYes, assertHomeWithinTree, watchRepo, watchUpstream } from "./lib/footprint.mjs";
import { assertNoLeak, proveDetectorCanFail, userNames } from "./lib/leak.mjs";
import { watchOutsideHome } from "./lib/outside.mjs";
import { assertCallsLeakNothing, forkHistory, forkTree, outboundCalls } from "./lib/surfaces.mjs";
import { KEY, createContribWorld } from "./lib/world.mjs";

const userWorktrees = (c) => c.world.gitOk(["worktree", "list", "--porcelain"], { cwd: c.user.dir }).split("\n").filter((line) => line.startsWith("worktree "));

function watched(c) {
  return { userRepo: watchRepo(c.user.dir), upstream: watchUpstream(c.world, c.upstream.bare), outside: watchOutsideHome(c.world), names: userNames(c), callsBefore: c.world.calls().length };
}

function assertNothingTouched(c, { userRepo, upstream, outside }) {
  userRepo.assertUntouched();
  upstream.assertUntouched();
  outside.assertUntouched();
  assertHomeWithinTree(c.world.home);
  assert.deepEqual(userWorktrees(c), [`worktree ${c.user.dir}`], "the user repository holds a worktree besides its own checkout");
}

function proveOutsideWatcherCanFail(c, { outside }) {
  const stray = join(c.world.sandbox.dirs.ghConfig, "stray.txt");
  writeFileSync(stray, "stray\n");
  try {
    assert.throws(() => outside.assertUntouched(), /ghConfig changed outside the Calmer home/, "the outside-home watcher does not see a stray file");
  } finally {
    rmSync(stray, { force: true });
  }
}

test("a fix sent as a pull request writes nothing outside the Calmer home, and nothing public carries a name of the user repository", async (t) => {
  const c = await createContribWorld(t);
  const watch = watched(c);
  proveDetectorCanFail(watch.names);

  ok(enter(c, "no"), "the entry");
  assertHomeBeforeYes(c.world.home);
  assertNothingTouched(c, watch);
  startFix(c);
  commitFix(c);
  ok(applyPreview(c, previewPull(c).id), "contribute send --apply");

  assertNothingTouched(c, watch);
  const commonDir = realpathSync(resolve(c.worktree, c.world.gitOk(["rev-parse", "--git-common-dir"], { cwd: c.worktree })));
  assert.equal(commonDir, realpathSync(join(c.clone, ".git")), "the contribution worktree does not belong to the managed clone");
  for (const path of [c.clone, c.worktree, join(c.world.home, "contrib", KEY, "record.json"), join(c.world.home, "contrib", KEY, "bundle.json"), join(c.world.home, "leases", "github.com", "ctxr-dev", "calmer", KEY)]) {
    assert.ok(existsSync(path), `${path} is not under the Calmer home`);
  }

  assertCallsLeakNothing(outboundCalls(c.world, watch.callsBefore), watch.names);
  assertNoLeak(postedTexts(c.world), watch.names, "the posted pull request");
  assertNoLeak([forkHistory(c), forkTree(c)], watch.names, "the history pushed to the fork");
  proveOutsideWatcherCanFail(c, watch);
});

test("an issue sent without a fix makes no clone and no worktree, writes nothing outside the Calmer home, and nothing public carries a name of the user repository", async (t) => {
  const c = await createContribWorld(t);
  const watch = watched(c);

  ok(enter(c, "no"), "the entry");
  ok(applyPreview(c, previewIssue(c).id), "contribute send --issue-only --apply");

  assertNothingTouched(c, watch);
  assert.equal(existsSync(c.clone), false, "an issue made the managed clone");
  assert.equal(existsSync(c.worktree), false, "an issue made a contribution worktree");
  assertCallsLeakNothing(outboundCalls(c.world, watch.callsBefore), watch.names);
  assertNoLeak(postedTexts(c.world), watch.names, "the posted issue");
});
