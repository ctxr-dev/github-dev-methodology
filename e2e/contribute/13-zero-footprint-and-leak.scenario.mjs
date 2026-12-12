import assert from "node:assert/strict";
import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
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
  return { userRepo: watchRepo(c.user.dir), upstream: watchUpstream(c.world, c.upstream.bare), outside: watchOutsideHome(c.world, c.worktreeTree), names: userNames(c), callsBefore: c.world.calls().length };
}

function assertNothingTouched(c, { userRepo, upstream, outside }) {
  userRepo.assertUntouched();
  upstream.assertUntouched();
  outside.assertUntouched();
  assertHomeWithinTree(c.world.home);
  assert.deepEqual(userWorktrees(c), [`worktree ${c.user.dir}`], "the user repository holds a worktree besides its own checkout");
}

function assertStrayIsSeen(watch, stray, pattern, created = stray) {
  mkdirSync(dirname(stray), { recursive: true });
  writeFileSync(stray, "stray\n");
  try {
    assert.throws(() => watch.outside.assertUntouched(), pattern, `the outside-home watcher does not see ${stray}`);
  } finally {
    rmSync(created, { recursive: true, force: true });
  }
}

function proveOutsideWatcherCanFail(c, watch) {
  const { world } = c;
  const account = /account changed outside the Calmer home/;
  assertStrayIsSeen(watch, join(world.sandbox.dirs.ghConfig, "stray.txt"), /ghConfig changed outside the Calmer home/);
  assertStrayIsSeen(watch, join(world.account, "stray.txt"), account);
  assertStrayIsSeen(watch, join(world.worktreesRoot, "stray.txt"), account);
  assertStrayIsSeen(watch, join(world.worktreesRoot, "github.com", "ctxr-dev", "stray.txt"), account);
  assertStrayIsSeen(watch, join(world.worktreesRoot, "github.com", "other", "calmer", "stray.txt"), account, join(world.worktreesRoot, "github.com", "other"));
}

function assertWorktreeUnderRecordedRoot(c) {
  const root = realpathSync(c.world.worktreesRoot);
  const placed = realpathSync(c.worktree);
  assert.equal(placed, join(root, "github.com", "ctxr-dev", "calmer", basename(placed)), "the contribution worktree is not at <root>/<host>/<owner>/<repo>/<folder>");
  assert.ok(!placed.startsWith(`${realpathSync(c.world.home)}/`), "the contribution worktree sits inside the Calmer home");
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
  assertWorktreeUnderRecordedRoot(c);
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
