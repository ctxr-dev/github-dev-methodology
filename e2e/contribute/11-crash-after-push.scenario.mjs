import assert from "node:assert/strict";
import { test } from "node:test";
import { ok } from "../scenarios/lib/cli.mjs";
import { applyPreview, commitFix, enter, previewPull, startFix } from "./lib/flow.mjs";
import { watchRepo, watchUpstream } from "./lib/footprint.mjs";
import { applyUntilSent, forkPosts, headReadBacks, pullPosts, readRecordFile, rewriteRecord, searchCalls } from "./lib/resume.mjs";
import { forkRefs } from "./lib/stops.mjs";
import { BRANCH, KEY, LOGIN, UPSTREAM_SLUG, createContribWorld } from "./lib/world.mjs";

const upstreamPulls = (c) => c.world.gh.world().contrib.pulls[UPSTREAM_SLUG] ?? [];

async function sentContribution(t) {
  const c = await createContribWorld(t);
  const userRepo = watchRepo(c.user.dir);
  const upstream = watchUpstream(c.world, c.upstream.bare);
  ok(enter(c, "no"), "the entry");
  startFix(c);
  const head = commitFix(c);
  const { id } = previewPull(c);
  return { c, userRepo, upstream, head, id, pushed: [`${head}\trefs/heads/${BRANCH}`] };
}

test("a crash right after the push leaves no pull request, and the rerun of --apply makes exactly one without a second fork or push", async (t) => {
  const { c, userRepo, upstream, id, pushed } = await sentContribution(t);

  const crashed = applyPreview(c, id, { extra: c.world.killAfter("push") });
  assert.deepEqual([crashed.status, crashed.signal], [null, "SIGKILL"], `the apply did not die right after the push\n${crashed.stdout}${crashed.stderr}`);
  assert.deepEqual(forkRefs(c), pushed, "the crash did not come right after the push");
  assert.equal(forkPosts(c.world).length, 1, "the fork was not made once before the crash");
  assert.deepEqual(pullPosts(c.world), [], "the pull request was made before the crash point");
  const searchesBefore = searchCalls(c.world).length;

  const rerun = applyUntilSent(c, id, {
    afterRenewal: () => {
      assert.deepEqual(pullPosts(c.world), [], "a renewed preview came after a pull request was made");
      assert.equal(forkPosts(c.world).length, 1, "a renewed preview came after a second fork");
      assert.deepEqual(forkRefs(c), pushed, "a renewed preview came after the fork refs moved");
    },
  });

  const posts = pullPosts(c.world);
  assert.equal(posts.length, 1, `the rerun did not make exactly one pull request (renewals: ${rerun.renewals})`);
  assert.equal(posts[0].body.head, `${LOGIN}:${BRANCH}`);
  assert.equal(forkPosts(c.world).length, 1, "the rerun made the fork again");
  assert.equal(upstreamPulls(c).length, 1, "the upstream holds more than one pull request");
  assert.deepEqual(forkRefs(c), pushed, "the rerun changed the refs of the fork");
  assert.ok(headReadBacks(c.world).length > 0, "the rerun did not read back by the list endpoint with the head filter");
  assert.equal(searchCalls(c.world).length, searchesBefore, "the rerun read back by search");
  assert.equal(readRecordFile(c.world.home, KEY).pull, upstreamPulls(c)[0].number, "the number of the pull request is not in the record");

  applyPreview(c, rerun.id);
  assert.equal(pullPosts(c.world).length, 1, "a further apply made another pull request");
  assert.equal(upstreamPulls(c).length, 1);
  upstream.assertUntouched();
  userRepo.assertUntouched();
});

test("a crash between the POST and its record is healed by the list endpoint: no second pull request and the number is written back", async (t) => {
  const { c, userRepo, upstream, id } = await sentContribution(t);
  ok(applyPreview(c, id), "contribute send --apply");
  const [first] = upstreamPulls(c);
  assert.equal(pullPosts(c.world).length, 1);

  rewriteRecord(c.world.home, KEY, { state: "pushed", pull: null, url: null });
  const searchesBefore = searchCalls(c.world).length;
  const readBacksBefore = headReadBacks(c.world).length;
  const rerun = applyUntilSent(c, id);

  assert.equal(pullPosts(c.world).length, 1, `the rerun made a second pull request (renewals: ${rerun.renewals})`);
  assert.equal(upstreamPulls(c).length, 1, "the upstream holds more than one pull request");
  assert.ok(headReadBacks(c.world).length > readBacksBefore, "the rerun did not read back by the list endpoint with the head filter");
  assert.equal(searchCalls(c.world).length, searchesBefore, "the rerun read back by search");
  const record = readRecordFile(c.world.home, KEY);
  assert.equal(record.pull, first.number, "the number was not written back to the record");
  assert.equal(record.state, "opened");
  assert.ok(rerun.result.stdout.includes(first.html_url), `the rerun did not print the pull request address\n${rerun.result.stdout}`);
  upstream.assertUntouched();
  userRepo.assertUntouched();
});
