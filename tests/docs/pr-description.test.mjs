import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { BUILT_IN } from "../../plugins/calmer/skills/calmer/scripts/core/naming/modes.mjs";
import { lintPostedText } from "../tools/lint-posted-text.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SKILL = "plugins/calmer/skills/calmer";
const TEMPLATE = join(SKILL, "assets/documents/pr-description.md");

const shipped = () => readFileSync(join(ROOT, TEMPLATE), "utf8");

function rootWith(t, text) {
  const root = mkdtempSync(join(tmpdir(), "calmer-description-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(join(ROOT, SKILL, "assets/posted"), join(root, SKILL, "assets/posted"), { recursive: true });
  mkdirSync(join(root, SKILL, "assets/documents"), { recursive: true });
  writeFileSync(join(root, TEMPLATE), text);
  return root;
}

test("the default PR description template is the built-in body of the naming engine", () => {
  assert.equal(shipped().trimEnd(), BUILT_IN.body);
});

test("the default PR description template passes the posted-text lint", async () => {
  assert.deepEqual(await lintPostedText({ root: ROOT }), []);
});

test("the posted-text lint reads this template: a changed copy of it fails and is named", async (t) => {
  const problems = await lintPostedText({ root: rootWith(t, shipped().replace("## Summary", "## SUMMARY!")) });
  assert.ok(problems.some((line) => line.startsWith("documents/pr-description.md ")), problems.join("\n"));
});
