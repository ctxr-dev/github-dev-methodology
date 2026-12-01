import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT, load } from "./lib/paths.mjs";

const { checks } = await load("commands/validate-release/status-context-split.mjs");
const SCHEMA = "tests/fixtures/contracts/schemas/status.schema.json";

const copyWith = (change) => {
  const root = mkdtempSync(join(tmpdir(), "status-release-"));
  mkdirSync(join(root, "tests/fixtures/contracts/schemas"), { recursive: true });
  cpSync(join(REPO_ROOT, SCHEMA), join(root, SCHEMA));
  if (change !== undefined) writeFileSync(join(root, SCHEMA), change(readFileSync(join(root, SCHEMA), "utf8")));
  return root;
};
const problemsOf = (root) => checks.flatMap((check) => check.run(root));

test("every check name starts with the slice id and the checks pass on this repository", () => {
  assert.ok(checks.length >= 3);
  for (const check of checks) assert.match(check.name, /^status-context-split: /);
  assert.deepEqual(problemsOf(REPO_ROOT), []);
});

test("a schema without a row field, with an extra row field or without a group fails and names it", () => {
  const dropped = problemsOf(copyWith((text) => text.replaceAll('"needs_you"', '"needs_someone"')));
  assert.ok(dropped.some((line) => line.includes("needs_you")), dropped.join("\n"));
  assert.ok(dropped.some((line) => line.includes("needs_someone")), dropped.join("\n"));
  const group = problemsOf(copyWith((text) => text.replaceAll('"foreign"', '"strangers"')));
  assert.ok(group.some((line) => line.includes("foreign")), group.join("\n"));
});

test("a missing schema file is one problem and not an exception", () => {
  const root = mkdtempSync(join(tmpdir(), "status-release-empty-"));
  assert.deepEqual(problemsOf(root), [`${SCHEMA} is missing`]);
});
