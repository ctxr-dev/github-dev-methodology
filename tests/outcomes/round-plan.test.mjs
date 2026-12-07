import assert from "node:assert/strict";
import { test } from "node:test";
import { planRerequests } from "../../plugins/calmer/skills/calmer/scripts/core/round.mjs";
import { PEOPLE, POLICY, REVIEWERS, SHA, baseSnapshot, readJson } from "./lib/world.mjs";

const OLD = "b".repeat(40);
const outcome = (reviewer, kind, state, reason = null) => ({ reviewer, kind, state, reason });
const redReview = (sha) => ({ author: PEOPLE.dana, state: "changes_requested", sha, at: "2026-12-01T08:00:00.000Z" });
const settled = { id: "T1", author: PEOPLE.dana, resolved: false, outdated: false, lastAuthor: PEOPLE.octo, commenters: [PEOPLE.dana, PEOPLE.octo], severity: "top" };
const plan = (patch, outcomes, reviewers = {}) => planRerequests({ ...baseSnapshot(), ...patch }, outcomes, { ...POLICY, reviewers });
const NONE = { userLogins: [], botLogins: [], teamSlugs: [] };

test("the frozen golden holds", () => {
  const { example } = readJson("tests/fixtures/contracts/plan-rerequests.json");
  assert.deepEqual(planRerequests(example.snapshot, example.outcomes, example.policy), example.result);
});

const CONTRACT = readJson("tests/fixtures/contracts/plan-rerequests.json");
const declaredParameters = (fn) => fn.toString().match(/^function\s*\w*\(([^)]*)\)/)[1].split(",").map((name) => name.trim());

test("planRerequests declares exactly the arguments of the frozen contract, with no extra defaulted one", () => {
  assert.deepEqual(declaredParameters(planRerequests), CONTRACT.arguments);
  assert.equal(planRerequests.length, CONTRACT.arguments.length);
});

test("the reviewer map travels inside policy.reviewers, and a reviewer cap there stops the plan", () => {
  const lower = { dana: { ...REVIEWERS.dana, rules: { round_cap: { review: 1 } } } };
  const base = { reviews: [redReview(OLD)], threads: [settled], history: { ciRedHeads: [], reviewRedHeads: ["1".repeat(40), "2".repeat(40)] } };
  const red = [outcome("dana", "human", "red_blocking", "changes_requested")];
  assert.deepEqual(plan(base, red, lower), NONE);
  assert.deepEqual(plan(base, red), { ...NONE, userLogins: ["dana"] });
});

test("a red review on an older head with its threads answered is asked again", () => {
  assert.deepEqual(plan({ reviews: [redReview(OLD)], threads: [settled] }, [outcome("dana", "human", "red_blocking", "changes_requested")]), { ...NONE, userLogins: ["dana"] });
});

test("a review on the current head is not asked again", () => {
  assert.deepEqual(plan({ reviews: [redReview(SHA)], threads: [settled] }, [outcome("dana", "human", "red_blocking", "changes_requested")]), NONE);
});

test("a reviewer whose thread is still unanswered is not asked", () => {
  const open = { ...settled, lastAuthor: PEOPLE.dana, commenters: [PEOPLE.dana] };
  assert.deepEqual(plan({ reviews: [redReview(OLD)], threads: [open] }, [outcome("dana", "human", "red_blocking", "changes_requested")]), NONE);
});

test("a fixed or outdated thread counts as settled", () => {
  const fixed = { ...settled, lastAuthor: PEOPLE.dana, resolved: true };
  const outdated = { ...settled, lastAuthor: PEOPLE.dana, outdated: true };
  for (const thread of [fixed, outdated]) assert.deepEqual(plan({ reviews: [redReview(OLD)], threads: [thread] }, [outcome("dana", "human", "red_blocking", "changes_requested")]).userLogins, ["dana"]);
});

test("a standing approval and a comment-only review are never asked again", () => {
  assert.deepEqual(plan({ reviews: [{ author: PEOPLE.dana, state: "approved", sha: SHA, at: "2026-12-01T09:10:00.000Z" }] }, [outcome("dana", "human", "green")]), NONE);
  assert.deepEqual(plan({ reviews: [{ author: PEOPLE.dana, state: "commented", sha: OLD, at: "2026-12-01T09:10:00.000Z" }] }, [outcome("dana", "human", "green")]), NONE);
});

test("a stale approver is asked once per head", () => {
  const reviews = [{ author: PEOPLE.dana, state: "approved", sha: OLD, at: "2026-12-01T08:00:00.000Z" }];
  assert.deepEqual(plan({ reviews }, [outcome("dana", "human", "stale", "approval_stale")]).userLogins, ["dana"]);
  const asked = [{ who: PEOPLE.dana, at: "2026-12-01T09:20:00.000Z" }];
  assert.deepEqual(plan({ reviews, requested: asked }, [outcome("dana", "human", "stale", "approval_stale")]), NONE);
});

test("a red reviewer already asked on this head is not asked twice", () => {
  const asked = [{ who: PEOPLE.dana, at: "2026-12-01T09:20:00.000Z" }];
  assert.deepEqual(plan({ reviews: [redReview(OLD)], threads: [settled], requested: asked }, [outcome("dana", "human", "red_blocking", "changes_requested")]), NONE);
});

test("nothing is asked past the review cap, and the cap itself still asks", () => {
  const heads = (count) => ({ ciRedHeads: [], reviewRedHeads: Array.from({ length: count }, (_, index) => String(index).repeat(40)) });
  const base = { reviews: [redReview(OLD)], threads: [settled] };
  const red = [outcome("dana", "human", "red_blocking", "changes_requested")];
  assert.equal(plan({ ...base, history: heads(3) }, red).userLogins.length, 1);
  assert.deepEqual(plan({ ...base, history: heads(4) }, red), NONE);
});

test("a bot goes to botLogins through the reviewers map, and a check is never asked", () => {
  const reviews = [{ author: PEOPLE.bot, state: "approved", sha: OLD, at: "2026-12-01T08:00:00.000Z" }];
  const stale = [outcome("review-bot", "bot", "stale", "approval_stale"), outcome("ci", "check", "red_blocking", "ci_red")];
  assert.deepEqual(plan({ reviews }, stale, { "review-bot": REVIEWERS["bot-advisory"] }), { ...NONE, botLogins: ["reviewer[bot]"] });
  assert.deepEqual(plan({ reviews }, stale), { ...NONE, botLogins: [] });
});

test("a silent gate bot gets its one re-request while the first ask still stands", () => {
  const asked = [{ who: PEOPLE.bot, at: "2026-12-01T09:01:00.000Z" }];
  const silent = [outcome("review-bot", "bot", "timed_out", "review_pending")];
  assert.deepEqual(plan({ requested: asked }, silent, { "review-bot": REVIEWERS["bot-gate"] }).botLogins, ["reviewer[bot]"]);
  const gone = [outcome("review-bot", "bot", "timed_out", "reviewer_timeout")];
  assert.deepEqual(plan({ requested: asked }, gone, { "review-bot": REVIEWERS["bot-gate"] }), NONE);
});

test("a team goes to teamSlugs and the lists are sorted and unique", () => {
  const lead = { id: "u3", login: "alpha", kind: "human", association: "owner", writeAccess: true };
  const reviews = [{ author: PEOPLE.dana, state: "approved", sha: OLD, at: "2026-12-01T08:00:00.000Z" }, { author: lead, state: "approved", sha: OLD, at: "2026-12-01T08:00:00.000Z" }];
  const outcomes = [outcome("dana", "human", "stale", "approval_stale"), outcome("alpha", "human", "stale", "approval_stale"), outcome("dana", "human", "stale", "approval_stale")];
  assert.deepEqual(plan({ reviews }, outcomes).userLogins, ["alpha", "dana"]);
});

const redHeads = (count) => Array.from({ length: count }, (_, index) => String(index).repeat(40));

test("three older red review heads still ask for a re-request and four stop it", () => {
  const asked = (count) => plan({ reviews: [redReview(OLD)], threads: [settled], history: { reviewRedHeads: redHeads(count), ciRedHeads: [] } }, [outcome("dana", "human", "red_blocking", "changes_requested")]);
  assert.deepEqual(asked(3).userLogins, ["dana"]);
  assert.deepEqual(asked(4), NONE);
});
