import assert from "node:assert/strict";
import { test } from "node:test";
import { answers, exits, ok } from "./lib/cli.mjs";
import { COPILOT, SLUG, askedOf, mutationsNamed, openPull, pullWorld, readOnly, reviewerAnswers, waiting, writesOf } from "./lib/pulls.mjs";

const OWEN = { kind: "User", id: "id-owen", login: "owen" };
const REQUEST_REVIEWS = ["pr", "request", "reviews"];
const SETTLE_SECONDS = 4;
const TEAM_FULL = /reviewer "acme\/leads" does not fit in the 15 pending requests that GitHub allows/;

function project(t, reviewers, pull = {}) {
  const world = pullWorld(t);
  const repo = world.repo(SLUG);
  ok(world.calmer(["init", "--answers", answers(["Q1.1", "pr-only"])], { cwd: repo.dir }), "init with the pull request profile");
  ok(world.calmer(["init", "--answers", answers(["Q4.1", "reviewers"], ...reviewerAnswers(reviewers))], { cwd: repo.dir }), "init with the reviewers");
  ok(world.calmer(["config", "set", "--scope", "repo", "review.settle_seconds", String(SETTLE_SECONDS)], { cwd: repo.dir }), "set the settle wait");
  openPull(world, 7, pull);
  const request = (...args) => world.calmerGh([...REQUEST_REVIEWS, "7", ...args], { cwd: repo.dir });
  return { world, repo, request };
}

const requestedLogins = (world) => askedOf(world, 7).requested.map((row) => row.login);
const sentInput = (world) => mutationsNamed(world, "requestReviewsByLogin").map((entry) => entry.graphql.variables.input);

function waitBetweenReadyAndObserve(world) {
  const calls = world.timing();
  const ready = calls.findIndex((call) => call.write);
  const observed = calls.slice(ready + 1).find((call) => call.operation === "Snapshot");
  return observed.start - calls[ready].end;
}

const MAIN_REVIEWERS = [
  { kind: "human", who: "dana" },
  { kind: "human", who: "kim", when: "if-nobody" },
  { kind: "bot", who: COPILOT },
];

test("a draft gets nobody, a dry run writes nothing, and --ready marks ready, waits, observes and requests only the gap", (t) => {
  const { world, request } = project(t, MAIN_REVIEWERS, { draft: true, codeowners: "* @owen\n", native: [OWEN] });
  assert.match(ok(request(), "request on a draft").stdout, /this pull request is a draft, so nobody is requested/);
  const dry = ok(request("--ready", "--dry-run"), "dry run with --ready");
  assert.match(dry.stdout, /dry run: would mark the pull request ready/);
  assert.match(dry.stdout, /dry run: would request dana, copilot-pull-request-reviewer\[bot\]/);
  assert.deepEqual(writesOf(world), []);
  assert.equal(askedOf(world, 7).draft, true);
  const first = ok(request("--ready"), "request with --ready");
  assert.match(first.stdout, /marked the pull request ready/);
  assert.match(first.stdout, /reviewer "kim" is a fallback and somebody is already present/);
  assert.match(first.stdout, /requested dana, copilot-pull-request-reviewer\[bot\]/);
  assert.deepEqual(writesOf(world).map((entry) => entry.graphql.roots[0]), ["markPullRequestReadyForReview", "requestReviewsByLogin"]);
  assert.ok(waitBetweenReadyAndObserve(world) >= SETTLE_SECONDS * 1000, "the observation waits settle_seconds after ready");
  assert.deepEqual(sentInput(world), [{ pullRequestId: "PR_e2e_7", userLogins: ["dana"], botLogins: [COPILOT], teamSlugs: [], union: true }]);
  assert.deepEqual(requestedLogins(world), ["owen", "dana", COPILOT]);
  assert.match(ok(request(), "second request").stdout, /nothing to request/);
  assert.equal(mutationsNamed(world, "requestReviewsByLogin").length, 1);
});

test("with no native source there is no wait, and the fallback reviewer is asked when nobody else is present", (t) => {
  const { world, request } = project(t, [{ kind: "human", who: "kim", when: "if-nobody" }], { draft: true });
  ok(request("--ready"), "request with --ready");
  assert.ok(waitBetweenReadyAndObserve(world) < (SETTLE_SECONDS - 1) * 1000, "no native source, no settle wait");
  assert.deepEqual(sentInput(world), [{ pullRequestId: "PR_e2e_7", userLogins: ["kim"], botLogins: [], teamSlugs: [], union: true }]);
});

test("the author is never asked, a reviewer for other files is skipped, and a reviewer for these files is asked", (t) => {
  const reviewers = [{ kind: "human", who: "fake-user" }, { kind: "human", who: "kim", when: "files", paths: ["docs/**"] }, { kind: "human", who: "dana", when: "files", paths: ["src/**"] }];
  const { world, request } = project(t, reviewers);
  const result = ok(request(), "request");
  assert.match(result.stdout, /reviewer "fake-user" is the author/);
  assert.match(result.stdout, /reviewer "kim": no changed file matches its paths/);
  assert.deepEqual(sentInput(world).map((input) => input.userLogins), [["dana"]]);
});

test("people go before teams, and a team that does not fit in the 15 pending requests is skipped", (t) => {
  const { world, request } = project(t, [{ kind: "team", who: "acme/leads" }, { kind: "human", who: "dana" }]);
  const crowd = Array.from({ length: 14 }, (_, index) => ({ kind: "User", id: `id-crowd-${index}`, login: `crowd${index}` }));
  world.gh.update((w) => { w.reviewRequests.PR_e2e_7.requested = crowd; });
  const result = ok(request(), "request with 14 pending");
  assert.match(result.stdout, TEAM_FULL);
  assert.deepEqual(sentInput(world).map((input) => [input.userLogins, input.teamSlugs, input.union]), [[["dana"], [], true]]);
  assert.equal(requestedLogins(world).length, 15);
});

test("a team is asked by slug when there is room, after the people", (t) => {
  const { world, request } = project(t, [{ kind: "team", who: "acme/leads" }, { kind: "human", who: "dana" }]);
  ok(request(), "request");
  assert.deepEqual(sentInput(world).map((input) => [input.userLogins, input.teamSlugs]), [[["dana"], ["acme/leads"]]]);
});

test("a person over the per-person cap is still asked, with a warning line", (t) => {
  const { world, request } = project(t, [{ kind: "human", who: "dana" }]);
  waiting(world, "dana", 5);
  const result = ok(request(), "request for a person with 5 reviews waiting");
  assert.match(result.stdout, /reviewer "dana" already has 5 reviews waiting, and the limit is 5/);
  assert.deepEqual(sentInput(world).map((input) => input.userLogins), [["dana"]]);
});

test("a backup reviewer over the per-person cap is skipped with its reason", (t) => {
  const { world, request } = project(t, [{ kind: "human", who: "kim", when: "if-nobody" }]);
  waiting(world, "kim", 5);
  const result = ok(request(), "request for a backup reviewer with 5 reviews waiting");
  assert.match(result.stdout, /reviewer "kim" already has 5 reviews waiting, and the limit is 5, so the backup reviewer is skipped/);
  assert.deepEqual(writesOf(world), []);
});

test("a request that GitHub drops is named, and the command exits 1", (t) => {
  const { world, request } = project(t, [{ kind: "human", who: "dana" }]);
  world.gh.update((w) => { delete w.reviewDirectory.users.dana; });
  const result = exits(request(), 1, "request of a login that GitHub no longer resolves");
  assert.match(result.stdout, /request-ignored: dana/);
  assert.equal(mutationsNamed(world, "requestReviewsByLogin").length, 1);
  assert.deepEqual(requestedLogins(world), []);
});

test("without write access nothing is requested and the answer says native only", (t) => {
  const { world, request } = project(t, [{ kind: "human", who: "dana" }]);
  readOnly(world);
  assert.match(ok(request(), "request without write access").stdout, /native only/);
  assert.deepEqual(writesOf(world), []);
});

test("a reviewer that has no stored id is unavailable and is named with the step that fixes it", (t) => {
  const world = pullWorld(t);
  const repo = world.repo(SLUG);
  world.gh.update((w) => { delete w.reviewDirectory.users.dana; });
  ok(world.calmer(["init", "--answers", answers(["Q1.1", "pr-only"])], { cwd: repo.dir }), "init with the pull request profile");
  const init = ok(world.calmer(["init", "--answers", answers(["Q4.1", "reviewers"], ...reviewerAnswers([{ kind: "human", who: "dana" }]))], { cwd: repo.dir }), "init with a reviewer that GitHub cannot resolve");
  assert.match(init.stdout + init.stderr, /reviewer "dana" has no id, so it is unavailable: run calmer init and add the reviewer again, which stores its id/);
  openPull(world, 7);
  const result = ok(world.calmerGh([...REQUEST_REVIEWS, "7"], { cwd: repo.dir }), "request");
  assert.match(result.stdout, /reviewer "dana" has no id, so it is unavailable/);
  assert.deepEqual(writesOf(world), []);
});

test("calmer pr request-reviews, the spelling of the documentation, reaches the command", (t) => {
  const { world, repo } = project(t, [{ kind: "human", who: "dana" }]);
  const result = world.calmerGh(["pr", "request-reviews", "7", "--dry-run"], { cwd: repo.dir });
  assert.equal(result.status, 0, `exit ${result.status}\nstdout: ${result.stdout}\nstderr: ${result.stderr}`);
  assert.match(result.stdout, /dry run: would request dana/);
});
