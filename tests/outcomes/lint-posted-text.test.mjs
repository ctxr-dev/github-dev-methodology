import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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

test("a posted folder that does not load is reported as one problem per member and is not thrown", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "lint-posted-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(join(REPO_ROOT, SKILL, "assets/posted"), join(root, SKILL, "assets/posted"), { recursive: true });
  writeFileSync(join(root, SKILL, "assets/posted/broken.json"), "{");
  writeFileSync(join(root, SKILL, "assets/posted/seeded.json"), JSON.stringify({ v: 1, templates: [{ id: "seeded.shapeless", rules: "reply" }] }));
  assert.deepEqual(await lintPostedText({ root }), ["broken.json: not valid JSON", "seeded.json: templates[0].text is missing"]);
});

const DESCRIPTION = join(SKILL, "assets/documents/pr-description.md");

function rootWithDescription(t, text) {
  const root = mkdtempSync(join(tmpdir(), "lint-description-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(join(REPO_ROOT, SKILL, "assets/posted"), join(root, SKILL, "assets/posted"), { recursive: true });
  if (text !== null) {
    mkdirSync(join(root, SKILL, "assets/documents"), { recursive: true });
    writeFileSync(join(root, DESCRIPTION), text);
  }
  return root;
}

const BUILT_IN_BODY = "## Summary\n\n<title>\n\n## How it was checked\n\n[Work item: <key>]\n";

test("the lint renders a description template with a work key and without one", async (t) => {
  assert.deepEqual(await lintPostedText({ root: rootWithDescription(t, BUILT_IN_BODY) }), []);
  const problems = await lintPostedText({ root: rootWithDescription(t, "## Summary\n\n<title>\n\nDone!\n\n[Work item: <key>]\n") });
  assert.ok(problems.some((line) => line.startsWith("documents/pr-description.md (no work key): ") && /exclamation mark/.test(line)), problems.join("\n"));
  assert.ok(problems.some((line) => line.startsWith("documents/pr-description.md (work key ABC-12): ") && /exclamation mark/.test(line)), problems.join("\n"));
});

test("a description template that holds a literal angle bracket text fails the lint", async (t) => {
  const problems = await lintPostedText({ root: rootWithDescription(t, "## Summary\n\n<title>\n\nSee <nothing>\n") });
  assert.ok(problems.some((line) => /it has angle brackets/.test(line)), problems.join("\n"));
});

test("a description template that the naming engine cannot render is named", async (t) => {
  const problems = await lintPostedText({ root: rootWithDescription(t, "## Summary\n\n<title:shout>\n") });
  assert.ok(problems.some((line) => line.startsWith("documents/pr-description.md ") && /unknown transform: shout/.test(line)), problems.join("\n"));
});

test("a tree without a description template lints the posted templates only", async (t) => {
  assert.deepEqual(await lintPostedText({ root: rootWithDescription(t, null) }), []);
});
