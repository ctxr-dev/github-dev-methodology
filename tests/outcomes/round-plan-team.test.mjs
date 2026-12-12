import assert from "node:assert/strict";
import { test } from "node:test";
import { planRerequests } from "../../plugins/calmer/skills/calmer/scripts/core/round.mjs";
import { POLICY, baseSnapshot } from "./lib/world.mjs";

const NONE = { userLogins: [], botLogins: [], teamSlugs: [] };
const REVIEWERS = {
  "acme/reviewers": { kind: "team", who: "acme/reviewers", id: "T_reviewers", when: "always", rules: {} },
  "acme/owners": { kind: "team", who: "acme/owners", id: "T_owners", when: "always", rules: {} },
  dana: { kind: "human", who: "dana", id: "U_dana", when: "always", rules: {} },
  "review-bot": { kind: "bot", who: "review-bot[bot]", id: "B_bot", when: "always", rules: {} },
};
const stale = (reviewer, kind) => ({ reviewer, kind, state: "stale", reason: "approval_stale" });
const plan = (patch, outcomes) => planRerequests({ ...baseSnapshot(), ...patch }, outcomes, { ...POLICY, reviewers: REVIEWERS });

test("a stale team approval is asked again as a team and never as a person", () => {
  assert.deepEqual(plan({}, [stale("acme/reviewers", "team")]), { ...NONE, teamSlugs: ["acme/reviewers"] });
});

test("a person, a bot and teams are planned in their own buckets, each sorted", () => {
  const found = plan({}, [stale("dana", "human"), stale("review-bot", "bot"), stale("acme/reviewers", "team"), stale("acme/owners", "team")]);
  assert.deepEqual(found, { userLogins: ["dana"], botLogins: ["review-bot[bot]"], teamSlugs: ["acme/owners", "acme/reviewers"] });
});

test("a team already asked after the push is not asked again", () => {
  const asked = { who: { kind: "team", id: "T_reviewers", login: "acme/reviewers" }, at: "2099-01-01T00:00:00.000Z" };
  assert.deepEqual(plan({ requested: [asked] }, [stale("acme/reviewers", "team")]), NONE);
});
