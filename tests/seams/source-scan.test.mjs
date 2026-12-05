import assert from "node:assert/strict";
import { test } from "node:test";
import { CODE_FILE, SKIPPED, sourceFiles } from "../repo-rules/lib/files.mjs";
import { REPO_ROOT } from "./lib/tmp.mjs";

const ANCHORS = [
  "plugins/calmer/skills/calmer/scripts/calmer.mjs",
  "tests/reviewers/run.test.mjs",
  "e2e/run.mjs",
  "evals/run.mjs",
];

const FLOORS = { plugins: 430, tests: 830, e2e: 80, evals: 15 };

const inTree = (paths, tree) => paths.filter((path) => path.startsWith(`${tree}/`));

test("the source scan reads one pinned file of every tree that the size and comment rules claim to cover", () => {
  const scanned = new Set(sourceFiles(REPO_ROOT));
  assert.deepEqual(ANCHORS.filter((path) => !scanned.has(path)), []);
});

test("the source scan holds at least as many files in each tree as the floor that was measured", () => {
  const scanned = sourceFiles(REPO_ROOT);
  const short = Object.entries(FLOORS)
    .filter(([tree, floor]) => inTree(scanned, tree).length < floor)
    .map(([tree, floor]) => `${tree} holds ${inTree(scanned, tree).length} scanned files, below the floor of ${floor}`);
  assert.deepEqual(short, []);
});

test("the code pattern and the skip list are the ones that the size and comment rules were written for", () => {
  assert.equal(CODE_FILE.source, String.raw`\.(?:mjs|cjs|js)$`);
  assert.equal(SKIPPED.source, String.raw`^(?:tests\/fixtures\/|\.claude\/|\.agents\/|\.omp\/|node_modules\/|.*\/node_modules\/)`);
});
