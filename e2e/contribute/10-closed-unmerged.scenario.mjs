import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ok } from "../scenarios/lib/cli.mjs";
import { writeNames } from "./lib/calls.mjs";
import { approvedCopy, closePull, leaseHead, leaseStates, seedSnapshot, serveUpstreamPullState, upstreamPull } from "./lib/closed.mjs";
import { applyPreview, commitFix, enter, previewPull, startFix } from "./lib/flow.mjs";
import { watchRepo, watchUpstream } from "./lib/footprint.mjs";
import { KEY, UPSTREAM_SLUG, createContribWorld } from "./lib/world.mjs";

async function closedContribution(t) {
  const c = await createContribWorld(t);
  const userRepo = watchRepo(c.user.dir);
  const upstream = watchUpstream(c.world, c.upstream.bare);
  ok(enter(c, "no"), "the entry");
  startFix(c);
  const head = commitFix(c);
  ok(applyPreview(c, previewPull(c).id), "contribute send --apply");
  const [pull] = c.world.gh.world().contrib.pulls[UPSTREAM_SLUG];
  assert.equal(leaseHead(c.world).state, "held", `the open contribution does not hold its lease: ${leaseStates(c.world)}`);
  serveUpstreamPullState(c.world);
  seedSnapshot(c.world, pull.number, head);
  closePull(c.world, pull.number);
  return { c, pull, userRepo, upstream, writesBefore: writeNames(c.world) };
}

const watchClosed = ({ c, pull }) => c.world.calmer(["pr", "watch", String(pull.number), "--bounded", "30"], { cwd: c.worktree });

test("a contribution closed unmerged is met with silence: no write call, no reopen, and the lease is released", async (t) => {
  const run = await closedContribution(t);
  const { c, pull, userRepo, upstream, writesBefore } = run;
  const watched = watchClosed(run);
  const output = `${watched.stdout}${watched.stderr}`;

  assert.deepEqual(writeNames(c.world), writesBefore, `a call that writes was made after the close\n${output}`);
  assert.equal(upstreamPull(c.world, pull.number).state, "closed", "the contribution was reopened");
  assert.equal(upstreamPull(c.world, pull.number).merged, false);
  assert.equal(leaseHead(c.world).state, "released", `the lease is still held after the flow read the closed state: ${leaseStates(c.world)}\n${output}`);
  assert.ok(existsSync(c.worktree), "the worktree is gone before the cleanup");
  assert.ok(existsSync(join(c.world.home, "contrib", KEY)), "the contrib folder is gone before the cleanup");
  upstream.assertUntouched();
  userRepo.assertUntouched();
});

test("the user is told in the approved words that the maintainers closed the contribution", async (t) => {
  const run = await closedContribution(t);
  const watched = watchClosed(run);
  const copy = approvedCopy("CT-CLOSED");
  assert.equal(typeof copy, "string", "the approved copy has no CT-CLOSED");
  assert.ok(`${watched.stdout}${watched.stderr}`.includes(copy), `the watch did not say the approved words\n${watched.stdout}${watched.stderr}`);
});

test("control: an explicit release after the close ends the same lease chain and writes nothing, so the lease check can see a release", async (t) => {
  const run = await closedContribution(t);
  const { c, userRepo, upstream, writesBefore } = run;
  ok(c.world.calmer(["release", KEY], { cwd: c.worktree }), "release of the closed contribution");
  assert.equal(leaseHead(c.world).state, "released", `the release did not end the chain: ${leaseStates(c.world)}`);
  assert.deepEqual(writeNames(c.world), writesBefore, "the release made a call that writes");
  assert.ok(existsSync(c.worktree), "the release removed the worktree");
  upstream.assertUntouched();
  userRepo.assertUntouched();
});
