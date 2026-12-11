import assert from "node:assert/strict";
import { test } from "node:test";
import * as request from "../../plugins/calmer/skills/calmer/scripts/commands/pr-request-reviews.mjs";
import { computeOutcomes } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes.mjs";
import { planRerequests } from "../../plugins/calmer/skills/calmer/scripts/core/round.mjs";
import { buildSnapshot } from "../../plugins/calmer/skills/calmer/scripts/providers/github/snapshot.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { HEAD, actor, botComment, comment, contextOf, rawOf, threadOf } from "../reviewers/lib/raw.mjs";

const OLD = "b".repeat(40);
const POLICY = Object.freeze({ timeout_min: 15, round_cap: { ci: 2, review: 3 } });
const NOW = Date.parse("2026-12-01T09:40:00.000Z");
const botActor = actor("review-bot[bot]", "Bot");
const none = { userLogins: [], botLogins: [], teamSlugs: [] };
const asked = { ...none, botLogins: ["review-bot[bot]"] };
const reviewerOf = (mode) => ({ review: { kind: "bot", who: "review-bot[bot]", id: "id-review-bot[bot]", when: "always", rules: { mode } } });
const botReview = (sha, state = "COMMENTED") => ({ state, submittedAt: "2026-12-01T09:10:00.000Z", authorAssociation: "NONE", author: botActor, commit: { oid: sha } });
const finding = "critical: unchecked input";
const answered = (extra = {}) => threadOf([botComment(finding, { author: botActor }), comment("octo", { body: "fixed" })], extra);
const unanswered = (extra = {}) => threadOf([botComment(finding, { author: botActor })], extra);

const botOutcome = (outcomes) => outcomes.find((outcome) => outcome.reviewer === "review");

function world({ reviews = [botReview(OLD)], threads = [answered({ isOutdated: true })], mode = "gate", patch = {} } = {}) {
  const raw = rawOf({ reviews: { nodes: reviews }, reviewThreads: { pageInfo: { hasNextPage: false }, nodes: threads } });
  const snapshot = { ...buildSnapshot(raw, contextOf({ seen: new Map() })), ...patch };
  const reviewers = reviewerOf(mode);
  const outcomes = computeOutcomes({ snapshot, reviewers, policy: POLICY, now: NOW });
  return { snapshot, outcomes, plan: planRerequests(snapshot, outcomes, { ...POLICY, reviewers }) };
}

test("a gate bot that only commented on an older head, whose thread is outdated and answered, is asked again", () => {
  const { outcomes, plan } = world();
  assert.equal(botOutcome(outcomes).state, "red_blocking");
  assert.deepEqual(plan, asked);
});

test("a gate bot whose thread the author resolved without a reply is asked again", () => {
  assert.deepEqual(world({ threads: [unanswered({ isResolved: true })] }).plan, asked);
});

test("a gate bot whose thread is still open and unanswered is not asked", () => {
  assert.deepEqual(world({ threads: [unanswered()] }).plan, none);
});

test("a gate bot that reviewed the current head is not asked again", () => {
  assert.deepEqual(world({ reviews: [botReview(OLD), botReview(HEAD)], threads: [answered()] }).plan, none);
});

test("a gate bot already asked since the push is not asked a second time on the same head", () => {
  const { snapshot } = world();
  const requested = [{ who: snapshot.reviews[0].author, at: "2026-12-01T09:35:00.000Z" }];
  const again = world({ patch: { requested } });
  assert.deepEqual(again.plan, none);
});

test("an advisory bot with the same findings is not asked, because it never blocks", () => {
  const { outcomes, plan } = world({ mode: "advisory" });
  assert.equal(botOutcome(outcomes).state, "red_advisory");
  assert.deepEqual(plan, none);
});

test("a gate bot with a green review and no thread is not asked", () => {
  assert.deepEqual(world({ reviews: [botReview(OLD)], threads: [] }).plan, none);
});

const earlierRequest = { __typename: "ReviewRequestedEvent", createdAt: "2026-12-01T09:00:00.000Z", requestedReviewer: botActor };

test("pr request-reviews asks a silent gate bot again although a request from an older head is on record", async () => {
  const raw = rawOf({ reviews: { nodes: [botReview(OLD)] }, reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [answered({ isOutdated: true })] }, timelineItems: { nodes: [earlierRequest] } });
  const before = buildSnapshot(raw, contextOf({ seen: new Map() }));
  let snapshot = before;
  const provider = createFakeProvider();
  const calls = [];
  provider.changeHost.snapshot = async () => snapshot;
  provider.changeHost.requestReviews = async (ref, wanted) => {
    calls.push(wanted);
    snapshot = { ...before, requested: [{ who: before.reviews[0].author, at: "2026-12-01T09:39:00.000Z" }] };
    return {};
  };
  const output = [];
  const runtime = { config: (key) => ({ "review.reviewers": reviewerOf("gate") })[key] };
  const ctx = { changeHost: provider.changeHost, identity: { host: "github.com", owner: "o", repo: "r" }, runtime, sleep: async () => {}, random: () => 0.5, now: () => NOW, output: { line: async (text) => output.push(text) } };
  assert.equal(before.review.asked.some((row) => row.login === "review-bot[bot]"), true);
  assert.equal((await request.run(["7"], ctx)).exit, 0);
  assert.deepEqual(calls.map((wanted) => wanted.botLogins), [["review-bot[bot]"]]);
});
