import assert from "node:assert/strict";
import { test } from "node:test";
import { doneProblems } from "./lib/done.mjs";
import { ROOT, makeRoot } from "./lib/tree.mjs";

const RUNBOOK = "docs/dev/release.md";
const items = (count) => Array.from({ length: count }, (_, index) => `${index + 1}. Item ${index + 1} gates the tag.`).join("\n");
const bullets = (count) => Array.from({ length: count }, () => "- An item.").join("\n");

function runbook({ done = 18, rollbacks = 6, never = 2, declined = 2, later = 2, owner = "The owner does the browser steps." } = {}) {
  return [
    "# Release runbook",
    "## Rollbacks", items(rollbacks),
    "## Definition of done", items(done),
    "## Not in v2.0.0", "### Never", bullets(never), "### Declined", bullets(declined), "### Later", bullets(later),
    "## Owner steps", owner,
  ].join("\n\n");
}

const problemsOf = (t, text) => doneProblems(makeRoot(t, { [RUNBOOK]: text }));

test("the release runbook of this repository states the rollbacks, the definition of done and what is out", () => {
  assert.deepEqual(doneProblems(ROOT), []);
});

test("a runbook with six rollbacks, 18 items and the three lists has no problem", (t) => {
  assert.deepEqual(problemsOf(t, runbook()), []);
});

test("a definition of done with 17 items is refused", (t) => {
  assert.deepEqual(problemsOf(t, runbook({ done: 17 })), ["## Definition of done must list 18 numbered items, and it lists 17"]);
});

test("a definition of done with 19 items is refused", (t) => {
  assert.deepEqual(problemsOf(t, runbook({ done: 19 })), ["## Definition of done must list 18 numbered items, and it lists 19"]);
});

test("a runbook with five rollbacks is refused", (t) => {
  assert.deepEqual(problemsOf(t, runbook({ rollbacks: 5 })), ["## Rollbacks must list 6 numbered items, and it lists 5"]);
});

test("items that are numbered out of order are refused", (t) => {
  const [head, tail] = runbook().split("## Definition of done");
  const text = `${head}## Definition of done${tail.replace("2. Item 2", "7. Item 2")}`;
  assert.ok(problemsOf(t, text).some((problem) => problem.includes("## Definition of done")));
});

for (const heading of ["Never", "Declined", "Later"]) {
  test(`the ${heading} list of the out-of-scope section must hold an item`, (t) => {
    const text = runbook({ [heading.toLowerCase()]: 0 });
    assert.deepEqual(problemsOf(t, text), [`### ${heading} under ## Not in v2.0.0 must list at least one item`]);
  });
}

test("a runbook with no owner steps text is refused", (t) => {
  assert.deepEqual(problemsOf(t, runbook({ owner: "" })), ["## Owner steps has no text"]);
});

test("a missing section is named", (t) => {
  const text = runbook().replace("## Rollbacks", "## Something else");
  assert.ok(problemsOf(t, text).includes("docs/dev/release.md has no ## Rollbacks section"));
});

test("a missing runbook is named", (t) => {
  assert.deepEqual(doneProblems(makeRoot(t)), [`${RUNBOOK} is missing`]);
});
