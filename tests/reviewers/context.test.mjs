import assert from "node:assert/strict";
import { test } from "node:test";
import { configOf, reviewInputsOf } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/context.mjs";
import { reviewSettings } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes/settings.mjs";

const dana = { kind: "human", who: "dana", id: "id-dana", when: "always", rules: {} };
const inputsOf = (values = {}, ctx = {}) => reviewInputsOf((key) => values[key], ctx);

test("configOf reads through the runtime feed and turns a read that throws into undefined", () => {
  const feed = (key) => {
    if (key === "boom") throw new Error("no such key");
    return key === "a" ? 1 : undefined;
  };
  const found = configOf({ runtime: { config: feed } });
  assert.deepEqual([found.read("a"), found.read("boom"), found.read("zzz")], [1, undefined, undefined]);
});

test("with nothing set the inputs fall back to the registry defaults, no reviewers and the ask authority", () => {
  const found = inputsOf();
  assert.deepEqual(found.reviewers, {});
  assert.deepEqual(found.policy, { timeout_min: { bot: 15, check: 15 }, round_cap: { ci: 2, review: 3 }, mode: { human: "blocking", team: "blocking", bot: "advisory" } });
  assert.deepEqual([found.authority, found.entries.length, found.problems], ["ask", 0, []]);
});

test("the bot timeout, the round cap, the merge permission and the reviewers come from the config", () => {
  const found = inputsOf({ "review.timeout_min": { bot: 7 }, "review.round_cap": { ci: 1, review: 2 }, "permissions.merge": "scoped", "review.reviewers": { dana } });
  assert.deepEqual(found.policy, { timeout_min: { bot: 7, check: 15 }, round_cap: { ci: 1, review: 2 }, mode: { human: "blocking", team: "blocking", bot: "advisory" } });
  assert.equal(found.authority, "scoped");
  assert.deepEqual([Object.keys(found.reviewers), found.entries.map((entry) => entry.name)], [["dana"], ["dana"]]);
});

test("a timeout map without a bot entry keeps the default bot timeout and a map without a check entry keeps the default check timeout", () => {
  assert.deepEqual(inputsOf({ "review.timeout_min": { check: 30 } }).policy.timeout_min, { bot: 15, check: 30 });
  assert.deepEqual(inputsOf({ "review.timeout_min": { bot: 7 } }).policy.timeout_min, { bot: 7, check: 15 });
});

test("a plain number as the review timeout is the bot timeout and the check timeout", () => {
  assert.deepEqual(inputsOf({ "review.timeout_min": 40 }).policy.timeout_min, { bot: 40, check: 40 });
});

test("the review mode set in the config reaches the policy that attention reads", () => {
  const mode = { human: "gate", team: "blocking", bot: "blocking" };
  assert.deepEqual(inputsOf({ "review.mode": mode }).policy.mode, mode);
});

test("a setting stored as null counts as not set, as pr round reads it", () => {
  const found = inputsOf({ "review.reviewers": null, "review.timeout_min": null, "review.mode": null, "review.round_cap": null });
  assert.deepEqual(found.reviewers, {});
  assert.deepEqual(found.policy, reviewSettings(() => undefined).policy);
});

test("pr watch, status and pr round read the same settings, so no setting reaches one of them only", () => {
  const values = { "review.timeout_min": { bot: 9, check: 21 }, "review.round_cap": { ci: 4, review: 5 }, "review.mode": { human: "gate", team: "gate", bot: "gate" }, "review.reviewers": { dana, gone: null } };
  const found = inputsOf(values);
  const round = reviewSettings((key) => values[key]);
  assert.deepEqual([found.reviewers, found.policy], [round.reviewers, round.policy]);
});

test("a reviewer set to null is dropped from the map that attention reads, and the rest stay", () => {
  const found = inputsOf({ "review.reviewers": { dana, gone: null } });
  assert.deepEqual(Object.keys(found.reviewers), ["dana"]);
  assert.deepEqual(found.problems, []);
});

test("a rule that the registry does not mark per reviewer is a problem, and one that it marks is allowed", () => {
  assert.match(inputsOf({ "review.reviewers": { dana: { ...dana, rules: { merge_style: "squash" } } } }).problems[0], /"merge_style"/);
  assert.deepEqual(inputsOf({ "review.reviewers": { dana: { ...dana, rules: { mode: "gate" } } } }).problems, []);
});

test("an injected reviewers map and policy win over the config, and an injected registry decides the allowed rules", () => {
  const policy = { timeout_min: 1, round_cap: { ci: 9, review: 9 } };
  const injected = inputsOf({ "review.reviewers": { dana } }, { reviewers: {}, policy });
  assert.deepEqual([injected.reviewers, injected.policy], [{}, policy]);
  const registry = { rows: new Map([["review.mode", { id: "review.mode", per_reviewer: false }]]) };
  const strict = inputsOf({ "review.reviewers": { dana: { ...dana, rules: { mode: "gate" } } } }, { registry });
  assert.match(strict.problems[0], /"mode"/);
});
