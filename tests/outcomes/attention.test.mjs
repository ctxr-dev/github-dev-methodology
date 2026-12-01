import assert from "node:assert/strict";
import { test } from "node:test";
import { attention } from "../../plugins/calmer/skills/calmer/scripts/core/attention.mjs";
import { compileSchema } from "../../plugins/calmer/skills/calmer/scripts/core/data.mjs";
import { inputOf, readJson } from "./lib/world.mjs";

const cases = readJson("tests/fixtures/outcomes/attention-cases.json");
const checkOutput = compileSchema(readJson("tests/fixtures/contracts/schemas/attention-output.schema.json"));

function deepFreeze(value) {
  if (value !== null && typeof value === "object") for (const item of Object.values(value)) deepFreeze(item);
  return Object.freeze(value);
}

test("the frozen golden pair holds", () => {
  assert.deepEqual(attention(readJson("tests/fixtures/contracts/attention-input.json")), readJson("tests/fixtures/contracts/attention-output.json"));
});

for (const testCase of cases) {
  test("attention: " + testCase.name, () => {
    const input = deepFreeze(inputOf(testCase));
    const found = attention(input);
    const { since, outcomes, ...tuple } = testCase.expect;
    assert.deepEqual({ verdict: found.verdict, event: found.event, reason: found.reason, needs_you: found.needs_you, exit: found.exit }, tuple);
    if (since !== undefined) assert.equal(found.since, since);
    if (outcomes !== undefined) assert.deepEqual(found.outcomes, outcomes);
    assert.deepEqual(checkOutput(found), []);
    assert.deepEqual(attention(inputOf(testCase)), found);
    assert.equal(found.needs_you, found.verdict === "you" || (found.verdict === "ready" && found.exit === 4));
  });
}

test("the cases cover every verdict, every event and every reason except review_skipped, which only an outcome can carry", () => {
  const verdicts = new Set(cases.map((entry) => entry.expect.verdict));
  const events = new Set(cases.map((entry) => entry.expect.event));
  const reasons = new Set(cases.map((entry) => entry.expect.reason));
  assert.deepEqual([...verdicts].sort(), ["agent", "done", "ready", "waiting", "you"]);
  assert.deepEqual([...events].sort(), ["ci", "handoff", "closed", "merged", "queue", "ready", "review"].sort());
  const missing = readJson("tests/fixtures/contracts/reasons.json").values.filter((reason) => !reasons.has(reason));
  assert.deepEqual(missing, ["review_skipped"]);
});

test("a snapshot with no queue and a hostile queue state is waited on and never ready", () => {
  const found = attention(inputOf({ patch: { queue: { position: 1, state: "surprise" } } }));
  assert.deepEqual([found.verdict, found.reason, found.needs_you], ["waiting", "queued", false]);
});

test("missing optional input falls back to safe defaults", () => {
  const { snapshot, now } = inputOf({});
  const found = attention({ snapshot, now });
  assert.deepEqual([found.verdict, found.reason, found.needs_you, found.exit], ["you", "all_green", true, 4].map((value, index) => (index === 0 ? "ready" : value)));
});
