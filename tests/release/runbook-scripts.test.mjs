import assert from "node:assert/strict";
import { test } from "node:test";
import { runbookScriptProblems } from "./lib/runbook-scripts.mjs";
import { ROOT, makeRoot } from "./lib/tree.mjs";

const RUNBOOK = "docs/dev/release.md";
const packageJson = (scripts) => JSON.stringify({ scripts });

test("every npm script that the release runbook of this repository runs is a script of package.json", () => {
  assert.deepEqual(runbookScriptProblems(ROOT), []);
});

test("a runbook that runs only scripts of package.json has no problem", (t) => {
  const root = makeRoot(t, {
    [RUNBOOK]: "Run `npm run check`, then `npm run record -- --release` and `npm run dev:omp -- --remove`.",
    "package.json": packageJson({ check: "a", record: "b", "dev:omp": "c" }),
  });
  assert.deepEqual(runbookScriptProblems(root), []);
});

test("a script that the runbook runs and package.json lacks is named once", (t) => {
  const root = makeRoot(t, {
    [RUNBOOK]: "Run `npm run dev:calmer -- init`, then `npm run dev:calmer -- config move a b`, then `npm run check`.",
    "package.json": packageJson({ check: "a" }),
  });
  assert.deepEqual(runbookScriptProblems(root), [`${RUNBOOK} runs npm run dev:calmer, and package.json has no dev:calmer script`]);
});

test("a script name with a colon is read whole", (t) => {
  const root = makeRoot(t, { [RUNBOOK]: "Run `npm run check:matrix`.", "package.json": packageJson({ check: "a" }) });
  assert.deepEqual(runbookScriptProblems(root), [`${RUNBOOK} runs npm run check:matrix, and package.json has no check:matrix script`]);
});

test("a missing runbook is named", (t) => {
  assert.deepEqual(runbookScriptProblems(makeRoot(t, { "package.json": packageJson({}) })), [`${RUNBOOK} is missing`]);
});

test("a missing package.json is named", (t) => {
  const problems = runbookScriptProblems(makeRoot(t, { [RUNBOOK]: "Run `npm run check`.", "package.json": null }));
  assert.equal(problems.length, 1);
  assert.match(problems[0], /package\.json/);
});
