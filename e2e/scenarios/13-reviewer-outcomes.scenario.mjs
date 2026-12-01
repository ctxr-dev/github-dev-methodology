import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { exits, ok, previewId } from "./lib/cli.mjs";
import { COPILOT, change, commitOf, minutesAgo, mutationsNamed, openPull, pushCommit, request, resolveThread, review, reviewProject, thread, writesOf } from "./lib/pulls.mjs";

const LINE = /#(\d+) (\w+): (\w+)( \[needs you\])?/;
const NOT_READY = 3;
const NEEDS_YOU = 4;

const RED = { rollup: "FAILURE", checks: [{ name: "build", status: "COMPLETED", conclusion: "FAILURE", required: true }] };
const RUNNING = { rollup: "PENDING", checks: [{ name: "build", status: "IN_PROGRESS", conclusion: null, required: true }] };

const watch = (world, repo, number) => world.calmerGh(["pr", "watch", String(number), "--bounded", "1"], { cwd: repo.dir });

function verdict(result, exit) {
  assert.equal(result.status, exit, `pr watch exited ${result.status}, expected ${exit}\nstdout: ${result.stdout}\nstderr: ${result.stderr}`);
  const found = LINE.exec(result.stdout);
  assert.ok(found, `pr watch printed no state line:\n${result.stdout}`);
  return { event: found[2], reason: found[3], needsYou: found[4] !== undefined };
}

function envelope(result) {
  const lines = result.stdout.split("\n").filter(Boolean);
  return JSON.parse(lines.at(-1));
}

test("red CI is handed over, the fix waits on the new run, and green CI is ready", (t) => {
  const { world, repo } = reviewProject(t);
  openPull(world, 8, { headOptions: RED, mergeState: "BLOCKED" });
  assert.deepEqual(verdict(watch(world, repo, 8), NEEDS_YOU), { event: "ci", reason: "ci_red", needsYou: true });
  pushCommit(world, 8, "b2", RUNNING);
  change(world, 8, (pull) => { pull.mergeState = "BLOCKED"; });
  assert.deepEqual(verdict(watch(world, repo, 8), NOT_READY), { event: "ci", reason: "ci_running", needsYou: false });
  change(world, 8, (pull) => { Object.assign(pull.commits.at(-1), commitOf("b2")); pull.mergeState = "CLEAN"; });
  assert.deepEqual(verdict(watch(world, repo, 8), NEEDS_YOU), { event: "ready", reason: "all_green", needsYou: true });
});

test("changes requested, one round, one re-request, an approval, and the pull request is ready", (t) => {
  const { world, repo } = reviewProject(t, [{ kind: "human", who: "dana" }]);
  openPull(world, 9, { head: "a1", headOptions: { pushedAt: minutesAgo(30) }, reviewDecision: "CHANGES_REQUESTED", mergeState: "BLOCKED" });
  thread(world, 9, { id: "T1", author: "dana", body: "rename this to say what it holds" });
  review(world, 9, { login: "dana", state: "CHANGES_REQUESTED", head: "a1", at: minutesAgo(20) });
  assert.deepEqual(verdict(watch(world, repo, 9), NEEDS_YOU), { event: "review", reason: "changes_requested", needsYou: true });
  pushCommit(world, 9, "b2");
  const replies = join(world.sandbox.root, "replies.json");
  writeFileSync(replies, JSON.stringify([{ thread: "T1", kind: "fixed", line: "the name now says what it holds" }]));
  const preview = ok(world.calmerGh(["pr", "round", "9", "--replies", replies], { cwd: repo.dir }), "round preview");
  assert.match(preview.stdout, /\*\*Replies \(1\)\*\*/);
  assert.match(preview.stdout, /To dana, on thread T1\./);
  assert.match(preview.stdout, /Reply: Fixed in \[b200000\]\(https:\/\/github\.com\/acme\/widgets\/commit\/b2000000+\): the name now says what it holds/);
  assert.match(preview.stdout, /\*\*Reviewers to ask again \(1\)\*\*\n- dana/);
  assert.match(preview.stdout, /Nothing has been sent\./);
  assert.deepEqual(writesOf(world), []);
  const sent = ok(world.calmerGh(["pr", "round", "9", "--apply", previewId(preview)], { cwd: repo.dir }), "round apply");
  assert.match(sent.stdout, /sent reply T1/);
  assert.match(sent.stdout, /sent re-request dana/);
  assert.deepEqual(writesOf(world).map((entry) => entry.graphql.roots[0]), ["addPullRequestReviewThreadReply", "requestReviewsByLogin"]);
  const [asked] = mutationsNamed(world, "requestReviewsByLogin");
  assert.deepEqual(asked.graphql.variables.input, { pullRequestId: "PR_e2e_9", userLogins: ["dana"], botLogins: [], teamSlugs: [], union: true });
  assert.doesNotMatch(ok(world.calmerGh(["pr", "round", "9"], { cwd: repo.dir }), "second round preview").stdout, /Reviewers to ask again/);
  review(world, 9, { login: "dana", state: "APPROVED", at: minutesAgo(0) });
  resolveThread(world, "T1");
  change(world, 9, (pull) => { pull.reviewDecision = "APPROVED"; pull.mergeState = "CLEAN"; });
  assert.deepEqual(verdict(watch(world, repo, 9), NEEDS_YOU), { event: "ready", reason: "all_green", needsYou: true });
});

test("a bot that stays silent is waited for 15 minutes and then skipped", (t) => {
  const { world, repo } = reviewProject(t, [{ kind: "bot", who: COPILOT }]);
  openPull(world, 10, { headOptions: { pushedAt: minutesAgo(2) } });
  request(world, 10, { login: COPILOT, at: minutesAgo(1) });
  const early = watch(world, repo, 10);
  assert.deepEqual(verdict(early, NOT_READY), { event: "review", reason: "review_pending", needsYou: false });
  assert.match(early.stdout, /still waiting: review_pending/);
  change(world, 10, (pull) => { pull.commits[0].pushedAt = minutesAgo(30); });
  world.gh.update((w) => { w.reviewRequests.PR_e2e_10.asked[0].at = minutesAgo(25); });
  const late = world.calmerGh(["pr", "watch", "10", "--bounded", "1", "--json"], { cwd: repo.dir });
  assert.equal(late.status, NEEDS_YOU, late.stdout + late.stderr);
  const { data } = envelope(late);
  assert.equal(data.last.reason, "all_green");
  assert.deepEqual(data.last.outcomes.filter((outcome) => outcome.kind === "bot"), [{ reviewer: "copilot-pull-request-reviewer[bot]", kind: "bot", state: "timed_out", reason: "review_skipped" }]);
});

test("a green pull request without a required approval is named approval_required, and an approval makes it ready", (t) => {
  const { world, repo } = reviewProject(t);
  openPull(world, 11, { reviewDecision: "REVIEW_REQUIRED", mergeState: "BLOCKED" });
  assert.deepEqual(verdict(watch(world, repo, 11), NEEDS_YOU), { event: "handoff", reason: "approval_required", needsYou: true });
  review(world, 11, { login: "owen", state: "APPROVED", at: minutesAgo(0) });
  change(world, 11, (pull) => { pull.reviewDecision = "APPROVED"; pull.mergeState = "CLEAN"; });
  assert.deepEqual(verdict(watch(world, repo, 11), NEEDS_YOU), { event: "ready", reason: "all_green", needsYou: true });
});

test("a required check that never reports waits inside the window and is blocked_by_rules after it", (t) => {
  const { world, repo } = reviewProject(t);
  openPull(world, 12, { requiredContexts: ["build", "integration"], mergeState: "BLOCKED", headOptions: { pushedAt: minutesAgo(1) } });
  assert.deepEqual(verdict(watch(world, repo, 12), NOT_READY), { event: "ci", reason: "ci_running", needsYou: false });
  change(world, 12, (pull) => { pull.commits[0].pushedAt = minutesAgo(40); });
  assert.deepEqual(verdict(watch(world, repo, 12), NEEDS_YOU), { event: "ci", reason: "blocked_by_rules", needsYou: true });
});
