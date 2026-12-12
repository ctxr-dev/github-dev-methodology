import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO } from "../tools/classify-operations.mjs";
import { ownerMergeHits } from "../tools/gate/owner-merge.mjs";

const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
const RECORD_PORT = "e2e/clients/record-port.mjs";
const IN_THE_GATE_DIGEST = Object.freeze([
  RECORD_PORT,
  "e2e/clients/run.mjs",
  "e2e/live/run.mjs",
  "evals/run.mjs",
  "tests/mutation/run.mjs",
  "tests/mutation/lib/execute.mjs",
  "tests/mutation/lib/report.mjs",
  "tests/tools/gate/record.mjs",
  "tests/tools/gate/matrix.mjs",
  "tests/tools/gate/steps.mjs",
  "tests/tools/gate/verify.mjs",
  "tests/tools/release/integrity.mjs",
]);
const VALIDATE_RELEASE = Object.freeze([`${SCRIPTS}/commands/validate-release.mjs`, `${SCRIPTS}/commands/validate-release/release.mjs`]);
const REQUIRED = Object.freeze([...IN_THE_GATE_DIGEST, ...VALIDATE_RELEASE]);

const readJson = (path) => JSON.parse(readFileSync(join(REPO, path), "utf8"));
const ownerMerge = () => readJson("openspec/ownership/_lists.json").ownerMerge;
const gatePrefixes = () => readJson("openspec/ownership/process-tooling.json").prefixes;
const tracked = () => execFileSync("git", ["ls-files"], { cwd: REPO, encoding: "utf8" }).split("\n").filter(Boolean);
const covers = (prefix, path) => path === prefix || path.startsWith(`${prefix}/`);
const offTheList = (patterns, paths) => paths.filter((path) => ownerMergeHits(patterns, [path]).length === 0);
const outsideThePrefixes = (prefixes, paths) => paths.filter((path) => !prefixes.some((prefix) => covers(prefix, path)));
const deadPrefixes = (prefixes, files) => prefixes.filter((prefix) => !files.some((file) => covers(prefix, file)));

test("every file that writes a section of the release record or judges it is on the owner-merge list", () => {
  assert.deepEqual(offTheList(ownerMerge(), REQUIRED), []);
});

test("every file that writes a section of the release record or judges it, except the validate-release code, is under a gate prefix of process-tooling", () => {
  assert.deepEqual(outsideThePrefixes(gatePrefixes(), IN_THE_GATE_DIGEST), []);
});

test("every file that the completeness check names is tracked", () => {
  const files = new Set(tracked());
  assert.deepEqual(REQUIRED.filter((path) => !files.has(path)), []);
});

test("no gate prefix of process-tooling matches zero tracked files", () => {
  assert.deepEqual(deadPrefixes(gatePrefixes(), tracked()), []);
});

test("the completeness check names the record port when its entry is removed from the owner-merge list", () => {
  const without = ownerMerge().filter((pattern) => pattern !== RECORD_PORT);
  assert.deepEqual(offTheList(without, REQUIRED), [RECORD_PORT]);
});

test("the completeness check names the mutation library when its prefix is removed from the gate prefixes", () => {
  const without = gatePrefixes().filter((prefix) => prefix !== "tests/mutation/lib");
  assert.deepEqual(outsideThePrefixes(without, IN_THE_GATE_DIGEST), ["tests/mutation/lib/execute.mjs", "tests/mutation/lib/report.mjs"]);
});

test("the dead-prefix check names a gate prefix for a workflow file that does not exist", () => {
  assert.deepEqual(deadPrefixes([...gatePrefixes(), ".github/workflows/ci.yml"], tracked()), [".github/workflows/ci.yml"]);
});
