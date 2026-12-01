import assert from "node:assert/strict";
import { test } from "node:test";
import { attention } from "../../plugins/calmer/skills/calmer/scripts/core/attention.mjs";
import { computeOutcomes, evidenceLine, overOneBusinessDay, projectOutcome } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes.mjs";
import { PEOPLE, POLICY, REVIEWERS, NOW, SHA, baseSnapshot, inputOf } from "./lib/world.mjs";

const OLD = "b".repeat(40);
const review = (author, state, sha, at) => ({ author, state, sha, at });
const outcomesOf = (patch, reviewers = { dana: REVIEWERS.dana }) => computeOutcomes({ snapshot: { ...baseSnapshot(), ...patch }, reviewers, policy: POLICY, now: NOW }).map(projectOutcome);
const danaOf = (outcomes) => outcomes.find((outcome) => outcome.reviewer === "dana");

test("a push never clears changes requested", () => {
  const found = danaOf(outcomesOf({ reviews: [review(PEOPLE.dana, "changes_requested", OLD, "2026-12-01T08:00:00.000Z")] }));
  assert.deepEqual([found.state, found.reason], ["red_blocking", "changes_requested"]);
});

test("an approval on an older head is stale and on the head it is green", () => {
  assert.equal(danaOf(outcomesOf({ reviews: [review(PEOPLE.dana, "approved", OLD, "2026-12-01T08:00:00.000Z")] })).state, "stale");
  assert.equal(danaOf(outcomesOf({ reviews: [review(PEOPLE.dana, "approved", SHA, "2026-12-01T09:10:00.000Z")] })).state, "green");
});

test("approve plus request-changes is red, and only the author clears the red", () => {
  const asked = [review(PEOPLE.dana, "approved", SHA, "2026-12-01T08:00:00.000Z"), review(PEOPLE.dana, "changes_requested", SHA, "2026-12-01T09:00:00.000Z")];
  assert.equal(danaOf(outcomesOf({ reviews: asked })).state, "red_blocking");
  const cleared = [review(PEOPLE.dana, "changes_requested", OLD, "2026-12-01T08:00:00.000Z"), review(PEOPLE.dana, "approved", SHA, "2026-12-01T09:00:00.000Z")];
  assert.equal(danaOf(outcomesOf({ reviews: cleared })).state, "green");
  const lead = { id: "u3", login: "lead", kind: "human", association: "owner", writeAccess: true };
  const two = outcomesOf({ reviews: [review(lead, "approved", SHA, "2026-12-01T09:00:00.000Z"), review(PEOPLE.dana, "changes_requested", SHA, "2026-12-01T09:01:00.000Z")] });
  assert.deepEqual(two.filter((outcome) => outcome.kind === "human").map((outcome) => [outcome.reviewer, outcome.state]), [["dana", "red_blocking"], ["lead", "green"]]);
});

test("a bot green never clears a human red", () => {
  const found = attention(inputOf({ patch: { reviews: [review(PEOPLE.dana, "changes_requested", OLD, "2026-12-01T08:00:00.000Z"), review(PEOPLE.bot, "approved", SHA, "2026-12-01T09:30:00.000Z")] }, reviewers: { dana: "@dana", "bot-advisory": "@bot-advisory" } }));
  assert.notEqual(found.verdict, "ready");
  assert.equal(found.outcomes.find((outcome) => outcome.reviewer === "bot-advisory").state, "green");
});

test("a missing verdict is never green", () => {
  const asked = danaOf(outcomesOf({ requested: [{ who: PEOPLE.dana, at: "2026-12-01T09:05:00.000Z" }] }));
  assert.equal(asked.state, "pending");
  const unreadable = outcomesOf({ checks: [{ name: "test", required: true, state: "completed", result: null, attempt: 1, failureClass: null }] }, {});
  assert.deepEqual(unreadable[0], { reviewer: "ci", kind: "check", state: "unavailable", reason: "blocked_by_rules" });
  const noId = outcomesOf({}, { x: REVIEWERS.noid });
  assert.equal(noId.find((outcome) => outcome.reviewer === "x").state, "unavailable");
});

test("a timeout is never read as green", () => {
  const silent = outcomesOf({ requested: [{ who: PEOPLE.bot, at: "2026-12-01T09:10:00.000Z" }] }, { b: REVIEWERS["bot-advisory"] });
  assert.deepEqual(silent.find((outcome) => outcome.reviewer === "b"), { reviewer: "b", kind: "bot", state: "timed_out", reason: "review_skipped" });
});

test("a bot is read from its threads and review state, never from its check", () => {
  const found = outcomesOf({ checks: [{ name: "reviewer-bot", required: false, state: "completed", result: "success", attempt: 1, failureClass: null }] }, { b: REVIEWERS["bot-advisory"] });
  assert.equal(found.find((outcome) => outcome.reviewer === "b"), undefined);
});

test("a neutral or skipped check is green and no success on an automatic path", () => {
  for (const result of ["neutral", "skipped"]) {
    const checks = [{ name: "test", required: true, state: "completed", result, attempt: 1, failureClass: null }];
    assert.equal(outcomesOf({ checks }, {})[0].state, "green");
    const found = attention(inputOf({ patch: { author: "@dependabot", headPushedAt: "2026-11-10T09:00:00.000Z", checks }, authority: "scoped", policy: { scoped: { update: "patch" } } }));
    assert.equal(found.needs_you, true);
  }
});

test("the same snapshot gives the same output, whatever the clock does between calls", () => {
  const input = inputOf({ patch: { mergeState: "unknown" }, pollState: { unknownReads: 1 } });
  assert.deepEqual(attention(input), attention(input));
});

test("an optional check that failed is listed as advisory and never changes the verdict", () => {
  const found = attention(inputOf({ patch: { checks: [baseSnapshot().checks[0], { name: "lint", required: false, state: "completed", result: "failure", attempt: 1, failureClass: "test" }] } }));
  assert.equal(found.verdict, "ready");
  assert.deepEqual(found.outcomes[1], { reviewer: "lint", kind: "check", state: "red_advisory", reason: null });
});

test("a per-reviewer round cap can only lower the cap", () => {
  const lower = { dana: { ...REVIEWERS.dana, rules: { round_cap: { review: 1 } } } };
  const reviews = [review(PEOPLE.dana, "changes_requested", OLD, "2026-12-01T08:00:00.000Z")];
  const history = { ciRedHeads: [], reviewRedHeads: [OLD, "c".repeat(40)] };
  const input = { snapshot: { ...baseSnapshot(), reviews, history }, reviewers: lower, policy: POLICY, authority: "ask", lease: { key: "ENG-12" }, now: NOW, pollState: { unknownReads: 0 } };
  assert.equal(attention(input).reason, "round_cap_review");
  const raised = { dana: { ...REVIEWERS.dana, rules: { round_cap: { review: 9 } } } };
  assert.equal(attention({ ...input, reviewers: raised }).reason, "changes_requested");
});

test("the evidence line names the head, the checks and the reviewers, and says when no checks ran", () => {
  const none = { ...baseSnapshot(), checks: [] };
  assert.equal(evidenceLine(none, []), "head aaaaaaa; no checks ran; no reviewers");
  assert.equal(evidenceLine(baseSnapshot(), [{ reviewer: "ci", kind: "check", state: "green", reason: null }, { reviewer: "dana", kind: "human", state: "green", reason: null }]), "head aaaaaaa; 1 of 1 checks passed; dana green");
  const found = attention(inputOf({ patch: { checks: [], ci: { state: "completed", result: null } } }));
  assert.deepEqual([found.verdict, found.needs_you], ["ready", true]);
});

test("a wait over one business day is highlighted from since, across a weekend", () => {
  assert.equal(overOneBusinessDay("2026-11-27T17:00:00.000Z", "2026-12-01T09:00:00.000Z"), true);
  assert.equal(overOneBusinessDay("2026-11-27T17:00:00.000Z", "2026-11-30T12:00:00.000Z"), false);
  assert.equal(overOneBusinessDay("2026-11-27T17:00:00.000Z", "2026-12-01T18:00:00.000Z"), true);
  assert.equal(overOneBusinessDay("2026-12-01T09:00:00.000Z", "2026-12-01T20:00:00.000Z"), false);
  assert.equal(overOneBusinessDay("2026-12-01T09:00:00.000Z", "2026-12-02T10:00:00.000Z"), true);
  assert.equal(overOneBusinessDay("2026-11-28T09:00:00.000Z", "2026-11-29T20:00:00.000Z"), false);
});
