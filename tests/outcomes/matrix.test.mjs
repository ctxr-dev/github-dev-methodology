import assert from "node:assert/strict";
import { test } from "node:test";
import { attention } from "../../plugins/calmer/skills/calmer/scripts/core/attention.mjs";
import { inputOf, readJson } from "./lib/world.mjs";

const cells = readJson("tests/fixtures/outcomes/matrix-cases.json");

test("the matrix holds 5 events times 4 reviewer kinds", () => {
  assert.equal(cells.length, 20);
  assert.deepEqual([...new Set(cells.map((cell) => cell.event))].sort(), ["ci", "handoff", "queue", "ready", "review"]);
  assert.deepEqual([...new Set(cells.map((cell) => cell.kind))].sort(), ["bot", "check", "human", "team"]);
  assert.equal(new Set(cells.map((cell) => cell.event + "/" + cell.kind)).size, 20);
});

for (const cell of cells) {
  test("event " + cell.event + " with a " + cell.kind, () => {
    const found = attention(inputOf({ patch: cell.patch, reviewers: cell.reviewers }));
    assert.deepEqual({ event: found.event, verdict: found.verdict, reason: found.reason }, cell.expect);
  });
}
