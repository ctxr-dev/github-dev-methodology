import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { lintPostedText } from "../tools/lint-posted-text.mjs";
import { REPO_ROOT } from "./lib/world.mjs";

const SKILL = "plugins/calmer/skills/calmer";

test("every shipped posted template lints clean as rendered", async () => {
  assert.deepEqual(await lintPostedText(), []);
});

test("a seeded failing template fails the lint and names the file and the template", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "lint-posted-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(join(REPO_ROOT, SKILL, "assets/posted"), join(root, SKILL, "assets/posted"), { recursive: true });
  writeFileSync(join(root, SKILL, "assets/posted/seeded.json"), JSON.stringify({ v: 1, templates: [{ id: "seeded.bad", rules: "reply", text: "URGENT!!! Sure, {line}", sample: { line: "I have definitely fixed every single one of the many problems that you pointed out in the long review across all of the files that were changed in this pull request today and yesterday and all of the tests that cover the code that was touched in the second round of work." } }, { id: "seeded.unfilled", rules: "reply", text: "Not changed: {line}", sample: {} }] }));
  const problems = await lintPostedText({ root });
  assert.ok(problems.some((line) => line.startsWith("seeded.json seeded.bad: ") && /shouted word URGENT/.test(line)), problems.join("\n"));
  assert.ok(problems.some((line) => /seeded.unfilled: calmer: the template needs a value for line/.test(line)), problems.join("\n"));
});
