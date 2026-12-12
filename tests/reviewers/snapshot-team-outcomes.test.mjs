import assert from "node:assert/strict";
import { test } from "node:test";
import { attention } from "../../plugins/calmer/skills/calmer/scripts/core/attention.mjs";
import { doneSteps } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes/round-apply.mjs";
import { planRerequests } from "../../plugins/calmer/skills/calmer/scripts/core/round.mjs";
import { buildSnapshot } from "../../plugins/calmer/skills/calmer/scripts/providers/github/snapshot.mjs";
import { NOW, POLICY } from "../outcomes/lib/world.mjs";
import { contextOf, rawOf } from "./lib/raw.mjs";

const PUSHED = "2026-12-01T09:00:00Z";
const ASKED = "2026-12-01T09:30:00Z";
const core = { __typename: "Team", id: "T_kwDO-core", slug: "core", organization: { login: "acme" } };
const REVIEWERS = { "acme/core": { kind: "team", who: "acme/core", id: "T_kwDO-core", when: "always", rules: {} } };

function pendingTeamSnapshot() {
  const raw = rawOf({
    reviewRequests: { nodes: [{ requestedReviewer: core }] },
    timelineItems: { nodes: [{ __typename: "ReviewRequestedEvent", createdAt: ASKED, requestedReviewer: core }] },
  });
  return { ...buildSnapshot(raw, contextOf({ seen: new Map() })), headPushedAt: PUSHED };
}

test("a team that was asked and has not answered keeps the pull request waiting, never ready", () => {
  const snapshot = pendingTeamSnapshot();
  const found = attention({ snapshot, reviewers: REVIEWERS, policy: POLICY, authority: "ask", lease: { key: "ENG-12" }, now: NOW });
  assert.deepEqual([found.verdict, found.reason, found.needs_you], ["waiting", "review_pending", false]);
  assert.deepEqual(found.who.map((person) => person.login), ["acme/core"]);
});

test("a stale team approval is not asked again while the team is already asked on this head", () => {
  const snapshot = pendingTeamSnapshot();
  const outcomes = [{ reviewer: "acme/core", kind: "team", state: "stale", reason: "approval_stale" }];
  assert.deepEqual(planRerequests(snapshot, outcomes, { ...POLICY, reviewers: REVIEWERS }), { userLogins: [], botLogins: [], teamSlugs: [] });
});

test("a repeated apply sees the team request on GitHub and does not send it again", () => {
  const snapshot = pendingTeamSnapshot();
  const step = "re-request acme/core";
  assert.deepEqual([...doneSteps([step], { snapshot, runs: [], login: null })], [step]);
  assert.equal(doneSteps(["re-request acme/other"], { snapshot, runs: [], login: null }).size, 0);
});
