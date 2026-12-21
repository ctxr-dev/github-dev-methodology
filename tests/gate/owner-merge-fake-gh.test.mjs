import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ownerMergeHits } from "../tools/gate/owner-merge.mjs";
import { REPO_ROOT } from "./helpers.mjs";
import { gatePrefixes, merge, ownerMerge, pullRequestChanging } from "./owner-merge-pr.mjs";

const FAKE_GH = "tests/helpers/fake-gh";
const ADDED_LATER = `${FAKE_GH}/handlers/added-later.mjs`;
const readJson = (path) => JSON.parse(readFileSync(join(REPO_ROOT, path), "utf8"));
const covered = (prefix, path) => path === prefix || path.startsWith(`${prefix}/`);
const fakeGhFiles = () => execFileSync("git", ["ls-files", FAKE_GH], { cwd: REPO_ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
const aHandler = () => fakeGhFiles().find((path) => path.startsWith(`${FAKE_GH}/handlers/`));
const HARNESS_OWNERS = new Set(["process-tooling", "test-harness"]);
const featureOwnerFiles = () => readdirSync(join(REPO_ROOT, "openspec/ownership")).filter((name) => name.endsWith(".json") && !name.startsWith("_") && !HARNESS_OWNERS.has(name.slice(0, -".json".length)));
const ownedByAFeature = (path) => featureOwnerFiles().some((name) => readJson(`openspec/ownership/${name}`).prefixes.some((prefix) => covered(prefix, path)));

test("the fake GitHub has files to cover", () => {
  assert.ok(fakeGhFiles().length > 0);
  assert.ok(aHandler());
});

test("every file of the fake GitHub, whose request log the evals grade, is on the owner-merge list", () => {
  const off = [...fakeGhFiles(), ADDED_LATER].filter((path) => ownerMergeHits(ownerMerge(), [path]).length === 0);
  assert.deepEqual(off, []);
});

test("every file of the fake GitHub that no feature change owns is under a gate prefix of process-tooling", () => {
  const outside = fakeGhFiles().filter((path) => !ownedByAFeature(path) && !gatePrefixes().some((prefix) => covered(prefix, path)));
  assert.deepEqual(outside, []);
});

test("a handler that a feature change owns is on the owner-merge list, which the gate prefixes leave to that change", () => {
  const owned = fakeGhFiles().filter(ownedByAFeature);
  assert.ok(owned.length > 0);
  assert.deepEqual(owned.filter((path) => ownerMergeHits(ownerMerge(), [path]).length === 0), []);
});

for (const [name, path, existing] of [
  ["the file that writes the request log", `${FAKE_GH}/cli.mjs`, true],
  ["a handler", aHandler(), true],
  ["a handler that is added later", ADDED_LATER, false],
]) {
  test(`npm run merge refuses a pull request that changes only ${name} of the fake GitHub`, async () => {
    const { code, io, merges } = await merge(pullRequestChanging(path, { existing }));
    assert.deepEqual(merges, []);
    assert.equal(code, 4);
    assert.match(io.stderr(), /touches the owner-merge list and is merged by the owner/);
    assert.ok(io.stderr().split("\n").includes(`  ${path}`));
  });
}
