import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { LIMITS, limitProblems } from "./lib/limits.mjs";
import { ROOT, makeRoot } from "./lib/tree.mjs";

const README = readFileSync(join(ROOT, "README.md"), "utf8");

test("the README states every limit of the release", () => {
  assert.deepEqual(limitProblems(ROOT), []);
});

test("every limit has an id, a requirement and fragments", () => {
  assert.ok(LIMITS.length >= 20);
  assert.equal(new Set(LIMITS.map(({ id }) => id)).size, LIMITS.length);
  for (const { id, says, fragments } of LIMITS) {
    assert.match(id, /^[a-z]+(?:-[a-z]+)*$/);
    assert.ok(says.length > 10, id);
    assert.ok(fragments.length > 0 && fragments.every((fragment) => fragment.length > 5), id);
  }
});

for (const limit of LIMITS) {
  test(`the limit ${limit.id} is required: a README without its line fails and names it`, (t) => {
    const line = README.split("\n").find((candidate) => limit.fragments.every((fragment) => candidate.includes(fragment)));
    assert.ok(line, `${limit.id} is not in the README`);
    const problems = limitProblems(makeRoot(t, { "README.md": README.replace(line, "") }));
    assert.ok(problems.some((problem) => problem.includes(`the limit ${limit.id}`)), problems.join("; "));
  });
}

test("fragments that sit in different lines do not make one limit", (t) => {
  const limit = LIMITS.find(({ fragments }) => fragments.length > 1);
  const split = `${limit.fragments.join("\n")}\n`;
  const problems = limitProblems(makeRoot(t, { "README.md": split }));
  assert.ok(problems.some((problem) => problem.includes(`the limit ${limit.id}`)));
});

test("a README that is missing is named", (t) => {
  assert.deepEqual(limitProblems(makeRoot(t)), ["README.md is missing"]);
});
