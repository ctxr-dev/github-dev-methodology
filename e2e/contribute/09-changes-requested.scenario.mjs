import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { exits, ok, previewId } from "../scenarios/lib/cli.mjs";
import { writeNames, writesTo } from "./lib/calls.mjs";
import { watchRepo, watchUpstream } from "./lib/footprint.mjs";
import { PULL_TEXT, applyPreview, commitFix, contribute, enter, previewPull, startFix, writeText } from "./lib/flow.mjs";
import { MAINTAINER, THREAD, createOutsideWorld, minutesAgo, mutationsNamed, mutationsOf, openOutsidePull, openThread, oidOf, pushHead, requestChanges } from "./lib/outside-pull.mjs";
import { DEFAULT_REF, commitUpstreamFile } from "./lib/upstream-commit.mjs";
import { BRANCH, KEY } from "./lib/world.mjs";

const NEEDS_YOU = 4;
const NOT_READY = 3;
const REPLY_LINE = "the name now says what it holds";
const HEADS = ["a1", "b2", "c3", "d4", "e5"].map(oidOf);
const FIXES = { "src/answer.mjs": 'export const answer = 42;\nexport const unit = "none";\n' };
const MOVED = { name: "docs/notes.md", text: "notes\n", subject: "docs: add notes" };

const watch = (c) => c.world.calmerGh(["pr", "watch", "1", "--bounded", "1"], { cwd: c.worktree });
const round = (c, ...args) => c.world.calmerGh(["pr", "round", "1", ...args], { cwd: c.worktree });

function repliesFile(c) {
  const path = join(c.world.sandbox.root, "replies.json");
  writeFileSync(path, JSON.stringify([{ thread: THREAD, kind: "fixed", line: REPLY_LINE }]));
  return path;
}

test("changes requested: the fix is pushed only through send --apply, and the reply goes out through pr round only on apply", async (t) => {
  const c = await createOutsideWorld(t);
  const userRepo = watchRepo(c.user.dir);
  const upstream = watchUpstream(c.world, c.upstream.bare);
  ok(enter(c, "no"), "the entry with the answer no");
  startFix(c);
  const first = commitFix(c);
  ok(applyPreview(c, previewPull(c).id), "the first send --apply");
  openOutsidePull(c.world, { number: 1, head: first });
  requestChanges(c.world, 1, { head: first });
  openThread(c.world, 1);
  const held = watch(c);
  exits(held, NOT_READY, "pr watch with changes requested while this session holds the lease");
  assert.match(held.stdout, /#1 review: changes_requested/);
  assert.doesNotMatch(held.stdout, /\[needs you\]/, "the red went to the person although the lease is held");

  const second = commitFix(c, { files: FIXES, message: "fix(answer): name the unit" });
  const preview = ok(contribute(c, ["send", "--text-file", writeText(c, "pull", PULL_TEXT), KEY]), "the follow-up send preview");
  assert.match(preview.stdout, /push fix\/fix-1/);
  assert.match(preview.stdout, /Nothing has been sent\./);
  assert.deepEqual(c.world.gitOk(["ls-remote", c.fork.path]).split("\n"), [`${first}\trefs/heads/${BRANCH}`], "the preview pushed");
  ok(applyPreview(c, previewId(preview)), "the follow-up send --apply");
  assert.deepEqual(c.world.gitOk(["ls-remote", c.fork.path]).split("\n"), [`${second}\trefs/heads/${BRANCH}`]);
  assert.equal(c.world.git(["merge-base", "--is-ancestor", first, second], { cwd: c.fork.path }).status, 0, "the follow-up push was not a fast-forward");
  assert.deepEqual(writeNames(c.world), ["POST /repos/ctxr-dev/calmer/forks", "POST /repos/ctxr-dev/calmer/pulls"], "the follow-up made a second fork or pull request");
  assert.equal(writesTo(c.world, "POST", "/repos/ctxr-dev/calmer/pulls").length, 1);
  upstream.assertUntouched();

  pushHead(c.world, 1, second);
  const planned = ok(round(c, "--replies", repliesFile(c)), "the round preview");
  assert.match(planned.stdout, /\*\*Replies \(1\)\*\*/);
  assert.match(planned.stdout, new RegExp(`To ${MAINTAINER}, on thread ${THREAD}\\.`));
  assert.match(planned.stdout, new RegExp(`Reply: Fixed in \\[${second.slice(0, 7)}\\]\\(https://github\\.com/ctxr-dev/calmer/commit/${second}\\): ${REPLY_LINE}`));
  assert.match(planned.stdout, /Nothing has been sent\./);
  assert.deepEqual(mutationsOf(c.world), [], "the round preview wrote something");

  const sent = ok(round(c, "--apply", previewId(planned)), "the round apply");
  assert.match(sent.stdout, new RegExp(`sent reply ${THREAD}`));
  const [reply] = mutationsNamed(c.world, "addPullRequestReviewThreadReply");
  assert.equal(mutationsNamed(c.world, "addPullRequestReviewThreadReply").length, 1);
  assert.equal(reply.graphql.variables.input.pullRequestReviewThreadId, THREAD);
  assert.match(reply.graphql.variables.input.body, new RegExp(`^Fixed in \\[${second.slice(0, 7)}\\]`));
  userRepo.assertUntouched();
});

for (const [reds, asksAgain] of [[3, true], [4, false]]) {
  test(`${reds} earlier heads drew changes requested: ${asksAgain ? "the round is within the cap and asks the maintainer again" : "the cap is spent, the pull request is handed to the user and no re-request is planned"}`, async (t) => {
    const c = await createOutsideWorld(t);
    const userRepo = watchRepo(c.user.dir);
    ok(enter(c, "no"), "the entry with the answer no");
    startFix(c);
    commitFix(c);
    ok(applyPreview(c, previewPull(c).id), "the first send --apply");
    openOutsidePull(c.world, { number: 1, head: HEADS[0] });
    openThread(c.world, 1);
    HEADS.slice(0, reds).forEach((head, at) => {
      if (at > 0) pushHead(c.world, 1, head);
      requestChanges(c.world, 1, { head, at: minutesAgo(60 - at * 10) });
    });
    const newest = HEADS[reds];
    pushHead(c.world, 1, newest);

    const watched = watch(c);
    exits(watched, asksAgain ? NOT_READY : NEEDS_YOU, "pr watch at the round cap");
    if (asksAgain) {
      assert.match(watched.stdout, /#1 review: changes_requested/);
      assert.doesNotMatch(watched.stdout, /\[needs you\]/, "the red went to the person although the lease is held");
    } else assert.match(watched.stdout, /#1 handoff: round_cap_review \[needs you\]/);

    const planned = ok(round(c, "--replies", repliesFile(c)), "the round preview");
    assert.match(planned.stdout, /\*\*Replies \(1\)\*\*/);
    assert.match(planned.stdout, new RegExp(`Reply: Fixed in \\[${newest.slice(0, 7)}\\]`));
    if (asksAgain) assert.match(planned.stdout, /\*\*Reviewers to ask again \(1\)\*\*\n- maint-lee\n/);
    else assert.doesNotMatch(planned.stdout, /Reviewers to ask again/, "the round planned a re-request after the cap was spent");
    assert.deepEqual(mutationsOf(c.world), [], "the round preview wrote something");

    ok(round(c, "--apply", previewId(planned)), "the round apply");
    const roots = mutationsOf(c.world).map((entry) => entry.graphql.roots[0]);
    assert.deepEqual(roots, asksAgain ? ["addPullRequestReviewThreadReply", "requestReviewsByLogin"] : ["addPullRequestReviewThreadReply"]);
    userRepo.assertUntouched();
  });
}

test("the base moved: the merge of the default branch is pushed on top of the earlier push and nothing is forced", async (t) => {
  const c = await createOutsideWorld(t);
  const userRepo = watchRepo(c.user.dir);
  ok(enter(c, "no"), "the entry with the answer no");
  startFix(c);
  const first = commitFix(c);
  ok(applyPreview(c, previewPull(c).id), "the first send --apply");
  openOutsidePull(c.world, { number: 1, head: first });
  requestChanges(c.world, 1, { head: first });
  openThread(c.world, 1);
  const second = commitFix(c, { files: FIXES, message: "fix(answer): name the unit" });
  const moved = commitUpstreamFile(c.world, c.upstream, MOVED);
  const upstream = watchUpstream(c.world, c.upstream.bare);
  c.world.gitOk(["fetch", "origin"], { cwd: c.worktree });
  c.world.gitOk(["merge", "--no-edit", DEFAULT_REF], { cwd: c.worktree });
  const merged = c.world.gitOk(["rev-parse", "HEAD"], { cwd: c.worktree });
  assert.deepEqual(c.world.gitOk(["rev-list", "--parents", "-n1", merged], { cwd: c.worktree }).split(" "), [merged, second, moved]);

  const preview = ok(contribute(c, ["send", "--text-file", writeText(c, "pull", PULL_TEXT), KEY]), "the send preview after the merge");
  assert.match(preview.stdout, /push fix\/fix-1/);
  assert.deepEqual(c.world.gitOk(["ls-remote", c.fork.path]).split("\n"), [`${first}\trefs/heads/${BRANCH}`], "the preview pushed");
  ok(applyPreview(c, previewId(preview)), "the send --apply after the merge");
  assert.deepEqual(c.world.gitOk(["ls-remote", c.fork.path]).split("\n"), [`${merged}\trefs/heads/${BRANCH}`]);
  for (const earlier of [first, second]) {
    assert.equal(c.world.git(["merge-base", "--is-ancestor", earlier, merged], { cwd: c.fork.path }).status, 0, "the push rewrote history");
  }
  assert.deepEqual(writeNames(c.world), ["POST /repos/ctxr-dev/calmer/forks", "POST /repos/ctxr-dev/calmer/pulls"]);
  upstream.assertUntouched();
  userRepo.assertUntouched();
});

test("the branch was rebased after the push: nothing is forced and the fork keeps the pushed commit", async (t) => {
  const c = await createOutsideWorld(t);
  const userRepo = watchRepo(c.user.dir);
  ok(enter(c, "no"), "the entry with the answer no");
  startFix(c);
  const first = commitFix(c);
  ok(applyPreview(c, previewPull(c).id), "the first send --apply");
  commitUpstreamFile(c.world, c.upstream, MOVED);
  c.world.gitOk(["fetch", "origin"], { cwd: c.worktree });
  c.world.gitOk(["rebase", DEFAULT_REF], { cwd: c.worktree });
  assert.notEqual(c.world.gitOk(["rev-parse", "HEAD"], { cwd: c.worktree }), first, "the rebase kept the commit");

  const preview = ok(contribute(c, ["send", "--text-file", writeText(c, "pull", PULL_TEXT), KEY]), "the send preview after the rebase");
  const applied = applyPreview(c, previewId(preview));
  exits(applied, 1, "send --apply after the rebase");
  assert.match(applied.stderr, /nothing is pushed and nothing is forced/);
  assert.deepEqual(c.world.gitOk(["ls-remote", c.fork.path]).split("\n"), [`${first}\trefs/heads/${BRANCH}`]);
  assert.deepEqual(writeNames(c.world), ["POST /repos/ctxr-dev/calmer/forks", "POST /repos/ctxr-dev/calmer/pulls"]);
  userRepo.assertUntouched();
});
