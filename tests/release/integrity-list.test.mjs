import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { writeIntegrity } from "../tools/release/integrity.mjs";
import { integrityProblems } from "./lib/integrity.mjs";
import { makeRoot } from "./lib/tree.mjs";

const LIST = "plugins/calmer/integrity.json";

function put(root, path, text) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

test("a branch that has no integrity list and no release record has no problem", (t) => {
  assert.deepEqual(integrityProblems(makeRoot(t)), []);
});

test("a list that matches the plugin folder has no problem", (t) => {
  const root = makeRoot(t);
  writeIntegrity(root);
  assert.deepEqual(integrityProblems(root), []);
});

test("a file that changed after the list was written fails with the difference", (t) => {
  const root = makeRoot(t);
  writeIntegrity(root);
  put(root, "plugins/calmer/package.json", '{"name":"calmer","version":"9.9.9"}\n');
  assert.deepEqual(integrityProblems(root), [`package.json differs from ${LIST}`]);
});

test("a file that is not in the list is named", (t) => {
  const root = makeRoot(t);
  writeIntegrity(root);
  put(root, "plugins/calmer/new.txt", "new\n");
  assert.deepEqual(integrityProblems(root), [`new.txt is not in ${LIST}`]);
});

test("a committed release record needs the integrity list too", (t) => {
  const root = makeRoot(t);
  put(root, "evidence/release.json", "{}\n");
  assert.deepEqual(integrityProblems(root), [`${LIST} does not exist: write it with node tests/tools/release/integrity.mjs --integrity --write`]);
});

test("a plugin folder that cannot be read is reported and not thrown", (t) => {
  const root = makeRoot(t);
  put(root, "evidence/release.json", "{}\n");
  put(root, LIST, "not json");
  const problems = integrityProblems(root);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /not valid JSON/);
});
