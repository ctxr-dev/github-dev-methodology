import assert from "node:assert/strict";
import { test } from "node:test";
import { checks } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/release.mjs";
import { CHECKS, releaseProblems } from "./lib/problems.mjs";
import { ROOT, goodFiles, json, makeRoot } from "./lib/tree.mjs";

test("every release check passes on this repository", () => {
  assert.deepEqual(releaseProblems(ROOT), []);
});

test("each release check has its own name", () => {
  assert.equal(new Set(CHECKS.map(({ name }) => name)).size, CHECKS.length);
  assert.deepEqual(CHECKS.map(({ name }) => name), ["versions", "catalogs", "docs pin", "hook and extension paths", "package scripts", "package files", "package metadata", "changelog", "integrity list", "not shipped", "README limits", "runbook"]);
});

test("a problem is printed with the name of the check that found it", (t) => {
  const root = makeRoot(t, { "CHANGELOG.md": null });
  assert.ok(releaseProblems(root).includes("changelog: CHANGELOG.md is missing"));
});

test("a package.json with no repository is printed with the name of its check", (t) => {
  const { repository, ...withoutRepository } = JSON.parse(goodFiles()["package.json"]);
  const root = makeRoot(t, { "package.json": json(withoutRepository) });
  assert.ok(releaseProblems(root).includes('package metadata: package.json repository must be {"type":"git","url":"git+https://github.com/ctxr-dev/calmer.git"}'));
});

test("validate release runs the release guard on this repository", async () => {
  assert.equal(checks.length, 1);
  assert.equal(checks[0].name, "release files");
  assert.deepEqual(await checks[0].run(ROOT), []);
});

test("validate release says so when the guard is missing", async (t) => {
  const problems = await checks[0].run(makeRoot(t));
  assert.deepEqual(problems, ["tests/release/lib/problems.mjs is missing, so no release file is checked"]);
});
