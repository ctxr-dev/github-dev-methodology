import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { PR_STEPS } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lock-reasons.mjs";
import { classifyDump } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/classify.mjs";
import { REPO_ROOT } from "../seams/lib/tmp.mjs";

const CLASSIFY = "plugins/calmer/skills/calmer/scripts/providers/github/guard/classify.mjs";
const LOCK_REASONS_IMPORT = /import\s*\{[^}]*\bPR_STEPS\b[^}]*\}\s*from\s*"[^"]*core\/authority\/lock-reasons\.mjs"/;
const OWN_LIST = /\bPR_STEPS\s*=|"(?:reopen|rerun|reviewers)"/;
const NEEDS_STEP = /a pr row needs a step/;

const stepOf = (action) => action.replace(/^pr-/, "");
const problemsOf = (step) => classifyDump(
  { source: "test", graphql: [{ name: "noteThing", text: [] }], rest: [] },
  { exact: [{ form: "graphql", names: ["noteThing"], class: "pr", step }], families: [], gh: [] },
).problems.filter((line) => NEEDS_STEP.test(line));

test("CHA-11: the guard generator takes the pull request steps from the lock reasons and keeps no list of its own", () => {
  const source = readFileSync(join(REPO_ROOT, CLASSIFY), "utf8");
  assert.match(source, LOCK_REASONS_IMPORT);
  assert.doesNotMatch(source, OWN_LIST);
});

test("CHA-11: the generator accepts every pull request step of the lock reasons and names them all when it refuses another", () => {
  const steps = PR_STEPS.map(stepOf);
  assert.ok(steps.length > 0);
  assert.deepEqual(steps.filter((step) => problemsOf(step).length > 0), []);
  const refused = problemsOf("made-up");
  assert.equal(refused.length, 1);
  assert.deepEqual(steps.filter((step) => !refused[0].includes(step)), []);
});
