import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ownerMergeHits } from "../tools/gate/owner-merge.mjs";
import { REPO } from "../tools/classify-operations.mjs";

const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const REQUIRED = Object.freeze([
  `${SCRIPTS}/providers/github/merge.mjs`,
  `${SCRIPTS}/providers/github/merge-queue.mjs`,
  `${SCRIPTS}/providers/github/guard/operations.json`,
  `${SCRIPTS}/providers/github/guard/classify.mjs`,
  `${SCRIPTS}/providers/github/guard/index.mjs`,
  `${SCRIPTS}/commands/merge.mjs`,
  "tests/tools/classify-operations.mjs",
]);
const list = () => JSON.parse(readFileSync(join(REPO, "openspec/ownership/_lists.json"), "utf8")).ownerMerge;
const missing = (patterns) => REQUIRED.filter((path) => ownerMergeHits(patterns, [path]).length === 0);

test("the merge providers, the guard data, the merge command and the operation classifier are on the owner-merge list", () => {
  assert.deepEqual(missing(list()), []);
});

test("the completeness check fails and names the merge command when its entry is removed", () => {
  const without = list().filter((pattern) => !pattern.endsWith("commands/merge.mjs"));
  assert.deepEqual(missing(without), [`${SCRIPTS}/commands/merge.mjs`]);
});
