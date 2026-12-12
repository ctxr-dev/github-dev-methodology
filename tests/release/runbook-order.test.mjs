import assert from "node:assert/strict";
import { test } from "node:test";
import { treeFingerprint } from "../tools/gate/fingerprint.mjs";
import { readText } from "./lib/files.mjs";
import { ROOT } from "./lib/tree.mjs";

const RUNBOOK = "docs/dev/release.md";
const TREE_CHANGING_STEPS = ["## 1. Check the version and the package", "## 2. Review the security", "## 3. Archive the changes and write the integrity list"];
const CHECK_STEP = "## 4. Check the release candidate and write the record";
const MERGE_STEP = "## 5. Merge the release pull request";

const entry = (path, blob) => ({ mode: "100644", type: "blob", blob, path });
const positionsOf = (text, headings) => headings.map((heading) => text.indexOf(heading));

test("R3-SU-2: every step that changes the release tree comes before the step that checks it and writes the record", () => {
  const text = readText(ROOT, RUNBOOK);
  const positions = positionsOf(text, [...TREE_CHANGING_STEPS, CHECK_STEP, MERGE_STEP]);
  assert.ok(positions.every((position) => position >= 0), `a step heading is missing: ${positions.join(", ")}`);
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
});

test("R3-SU-2: the step that writes the record says that the archive and the integrity list change the fingerprint and that only the record is left out", () => {
  const text = readText(ROOT, RUNBOOK);
  const archive = text.slice(text.indexOf(TREE_CHANGING_STEPS[2]), text.indexOf(CHECK_STEP));
  const check = text.slice(text.indexOf(CHECK_STEP), text.indexOf(MERGE_STEP));
  for (const needle of ["integrity.mjs --integrity --write", "both change the fingerprint", "before the checks"]) assert.ok(archive.includes(needle), needle);
  for (const needle of ["npm run record -- --release", "leaves out only this file", "go back to step 1, 2 or 3"]) assert.ok(check.includes(needle), needle);
  assert.ok(!archive.includes("npm run record"), "the archive step must not write the record");
});

test("the fingerprint of the tree that the checks ran on equals the one of the tree with the record added, and differs once the integrity list is added after", () => {
  const checked = [entry("README.md", "a".repeat(40)), entry("plugins/calmer/integrity.json", "b".repeat(40))];
  const committed = [...checked, entry("evidence/release.json", "c".repeat(40))];
  assert.equal(treeFingerprint(committed), treeFingerprint(checked));
  assert.notEqual(treeFingerprint(checked), treeFingerprint(checked.slice(0, 1)));
});
