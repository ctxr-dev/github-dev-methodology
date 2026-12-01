import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { outcomesOf, planRerequests } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/rerequests-stub.mjs";

const frozen = JSON.parse(readFileSync(new URL("../fixtures/contracts/plan-rerequests.json", import.meta.url), "utf8"));

test("the stub keeps the frozen signature and reproduces the frozen example", () => {
  assert.equal(frozen.signature, "planRerequests(snapshot, outcomes, policy)");
  assert.equal(planRerequests.length, frozen.arguments.length);
  const { snapshot, outcomes, policy, result } = frozen.example;
  assert.deepEqual(planRerequests(snapshot, outcomes, policy), result);
});

test("only a stale outcome is re-requested, by kind", () => {
  const outcomes = [
    { reviewer: "dana", kind: "human", state: "green", reason: null },
    { reviewer: "acme/web", kind: "team", state: "stale", reason: null },
    { reviewer: "review-bot[bot]", kind: "bot", state: "stale", reason: null },
    { reviewer: "ci", kind: "check", state: "stale", reason: null },
  ];
  assert.deepEqual(planRerequests({}, outcomes, {}), { userLogins: [], botLogins: ["review-bot[bot]"], teamSlugs: ["acme/web"] });
  assert.deepEqual(outcomesOf({}, {}), []);
});
