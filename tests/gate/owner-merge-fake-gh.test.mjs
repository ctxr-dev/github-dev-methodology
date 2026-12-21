import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bufferIo } from "../tools/gate/cli.mjs";
import { writeSection } from "../tools/gate/record.mjs";
import { ownerMergeHits } from "../tools/gate/owner-merge.mjs";
import { CHECK_STEPS } from "../tools/gate/verify.mjs";
import { REPO_ROOT, checkoutModule, git, makeRepo, put } from "./helpers.mjs";

const FAKE_GH = "tests/helpers/fake-gh";
const ADDED_LATER = `${FAKE_GH}/handlers/added-later.mjs`;
const passing = (name) => ({ name, total: 1, failed: 0, skipped: 0 });
const readJson = (path) => JSON.parse(readFileSync(join(REPO_ROOT, path), "utf8"));
const ownerMerge = () => readJson("openspec/ownership/_lists.json").ownerMerge;
const gatePrefixes = () => readJson("openspec/ownership/process-tooling.json").prefixes;
const covered = (prefix, path) => path === prefix || path.startsWith(`${prefix}/`);
const fakeGhFiles = () => execFileSync("git", ["ls-files", FAKE_GH], { cwd: REPO_ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
const aHandler = () => fakeGhFiles().find((path) => path.startsWith(`${FAKE_GH}/handlers/`));
const HARNESS_OWNERS = new Set(["process-tooling", "test-harness"]);
const featureOwnerFiles = () => readdirSync(join(REPO_ROOT, "openspec/ownership")).filter((name) => name.endsWith(".json") && !name.startsWith("_") && !HARNESS_OWNERS.has(name.slice(0, -".json".length)));
const ownedByAFeature = (path) => featureOwnerFiles().some((name) => readJson(`openspec/ownership/${name}`).prefixes.some((prefix) => covered(prefix, path)));

function pullRequestChanging(path, { existing }) {
  const repo = makeRepo({ ownerMerge: ownerMerge(), extra: existing ? { [path]: "export const original = true;\n" } : {} });
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  git(repo.root, "checkout", "-q", "-b", "feat/x");
  put(repo.root, path, "export const original = false;\n");
  repo.commit("change one file of the fake GitHub");
  writeSection({ cwd: repo.root, commit: repo.head(), state: repo.state, section: "check", entries: CHECK_STEPS.map(passing), env: {} });
  return repo;
}

async function merge(repo) {
  const calls = [];
  const read = { headRefOid: repo.head(), headRefName: "feat/x", baseRefName: "main", isCrossRepository: false };
  const gh = (args) => (calls.push(args), args[1] === "view" ? JSON.stringify(read) : "merged\n");
  const io = bufferIo({ env: { GATE_ACCOUNT_HOME: repo.account }, cwd: repo.root });
  const { main } = await checkoutModule(repo, "merge.mjs");
  const code = await main(["7"], io, { gh, bootstrapCheck: () => [] });
  return { code, io, merges: calls.filter((args) => args[1] === "merge") };
}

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
