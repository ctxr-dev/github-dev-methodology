import assert from "node:assert/strict";
import { test } from "node:test";
import { attention } from "../../plugins/calmer/skills/calmer/scripts/core/attention.mjs";
import { buildSnapshot } from "../../plugins/calmer/skills/calmer/scripts/providers/github/snapshot.mjs";
import { HEAD, actor, botComment, contextOf, rawOf, threadOf } from "../reviewers/lib/raw.mjs";

const POLICY = Object.freeze({ timeout_min: 15, round_cap: { ci: 2, review: 3 } });
const NOW = Date.parse("2026-12-01T09:40:00.000Z");
const gateActor = actor("review-bot[bot]", "Bot");
const adviceActor = actor("advice-bot[bot]", "Bot");
const botEntry = (who, mode) => ({ kind: "bot", who, id: `id-${who}`, when: "always", rules: { mode } });
const gateOnly = { review: botEntry("review-bot[bot]", "gate") };
const gateAndAdvice = { review: botEntry("review-bot[bot]", "gate"), advice: botEntry("advice-bot[bot]", "advisory") };
const shaOf = (digit) => String(digit).repeat(40);
const commented = (author, sha) => ({ state: "COMMENTED", submittedAt: "2026-12-01T09:10:00.000Z", authorAssociation: "NONE", author, commit: { oid: sha } });
const finding = threadOf([botComment("critical: unchecked input", { author: gateActor })]);

function decide(reviews, reviewers) {
  const raw = rawOf({ reviews: { nodes: reviews }, reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [finding] } });
  return attention({ snapshot: buildSnapshot(raw, contextOf({ seen: new Map() })), reviewers, policy: POLICY, authority: "ask", now: NOW });
}

test("a gate bot that left findings on three older heads and on this head has spent the review cap", () => {
  const reviews = [1, 2, 3].map((digit) => commented(gateActor, shaOf(digit))).concat(commented(gateActor, HEAD));
  assert.equal(decide(reviews, gateOnly).reason, "round_cap_review");
});

test("a gate bot that left findings on two older heads and on this head is inside the review cap", () => {
  const reviews = [1, 2].map((digit) => commented(gateActor, shaOf(digit))).concat(commented(gateActor, HEAD));
  assert.notEqual(decide(reviews, gateOnly).reason, "round_cap_review");
});

test("comment rounds of an advisory bot do not spend the review cap of the gate bot", () => {
  const reviews = [1, 2, 3].map((digit) => commented(adviceActor, shaOf(digit))).concat(commented(gateActor, HEAD));
  assert.notEqual(decide(reviews, gateAndAdvice).reason, "round_cap_review");
});
