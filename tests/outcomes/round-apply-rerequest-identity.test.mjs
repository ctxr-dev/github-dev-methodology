import assert from "node:assert/strict";
import { test } from "node:test";
import { doneSteps } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes/round-apply.mjs";
import { buildSnapshot } from "../../plugins/calmer/skills/calmer/scripts/providers/github/snapshot.mjs";
import { contextOf, rawOf } from "../reviewers/lib/raw.mjs";

const PUSHED = "2026-12-01T09:00:00Z";
const ASKED = "2026-12-01T09:30:00Z";
const bareBot = { __typename: "Bot", id: "id-review-bot", login: "review-bot" };

function snapshotAskingFor(reviewer) {
  const raw = rawOf({
    reviewRequests: { nodes: [{ requestedReviewer: reviewer }] },
    timelineItems: { nodes: [{ __typename: "ReviewRequestedEvent", createdAt: ASKED, requestedReviewer: reviewer }] },
  });
  return { ...buildSnapshot(raw, contextOf({ seen: new Map() })), headPushedAt: PUSHED };
}

const done = (snapshot, step) => doneSteps([step], { snapshot, runs: [], login: null });

test("a re-request of a bot is done when GitHub holds the bot request, whichever way the step and GitHub write the login", () => {
  const snapshot = snapshotAskingFor(bareBot);
  assert.deepEqual([...done(snapshot, "re-request review-bot[bot]")], ["re-request review-bot[bot]"]);
  assert.deepEqual([...done(snapshot, "re-request review-bot")], ["re-request review-bot"]);
});

test("a re-request of a bot is not done by a request for another login", () => {
  const snapshot = snapshotAskingFor(bareBot);
  assert.equal(done(snapshot, "re-request other-bot[bot]").size, 0);
});
