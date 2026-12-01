import assert from "node:assert/strict";
import { test } from "node:test";
import { configOf, reviewInputsOf } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/context.mjs";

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
  assert.deepEqual(found.policy, { timeout_min: 15, round_cap: { ci: 2, review: 3 } });
  assert.deepEqual([found.authority, found.entries.length, found.problems], ["ask", 0, []]);
});

test("the bot timeout, the round cap, the merge permission and the reviewers come from the config", () => {
  const found = inputsOf({ "review.timeout_min": { bot: 7 }, "review.round_cap": { ci: 1, review: 2 }, "permissions.merge": "scoped", "review.reviewers": { dana } });
  assert.deepEqual(found.policy, { timeout_min: 7, round_cap: { ci: 1, review: 2 } });
  assert.equal(found.authority, "scoped");
  assert.deepEqual([Object.keys(found.reviewers), found.entries.map((entry) => entry.name)], [["dana"], ["dana"]]);
});

test("a timeout map without a bot entry keeps the default bot timeout", () => {
  assert.equal(inputsOf({ "review.timeout_min": { check: 30 } }).policy.timeout_min, 15);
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
