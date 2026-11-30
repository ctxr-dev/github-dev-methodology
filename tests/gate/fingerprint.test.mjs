import assert from "node:assert/strict";
import { test } from "node:test";
import { describeCommit, gateDigestOf, normalizePrefix, treeEntries, treeFingerprint } from "../tools/gate/fingerprint.mjs";
import { git, makeRepo, put } from "./helpers.mjs";

const fingerprintOf = (repo) => describeCommit(repo.root, repo.head()).fingerprint;

test("the fingerprint ignores evidence/release.json so committing the release record does not move it", () => {
  const repo = makeRepo();
  const before = fingerprintOf(repo);
  put(repo.root, "evidence/release.json", '{"v":1}\n');
  repo.commit("record");
  assert.equal(fingerprintOf(repo), before);
});

test("any other file under evidence/ moves the fingerprint and the gateDigest stays", () => {
  const repo = makeRepo();
  const before = describeCommit(repo.root, repo.head());
  put(repo.root, "evidence/notes.json", '{"v":1}\n');
  repo.commit("a file beside the release record");
  const after = describeCommit(repo.root, repo.head());
  assert.notEqual(after.fingerprint, before.fingerprint);
  assert.equal(after.gateDigest, before.gateDigest);
});

test("the fingerprint moves with a content change and with the executable bit alone", () => {
  const repo = makeRepo();
  const before = fingerprintOf(repo);
  git(repo.root, "update-index", "--chmod=+x", "src/app.mjs");
  git(repo.root, "commit", "-q", "-m", "chmod");
  const afterMode = fingerprintOf(repo);
  assert.notEqual(afterMode, before);
  put(repo.root, "src/app.mjs", "export const answer = 43;\n");
  repo.commit("edit");
  assert.notEqual(fingerprintOf(repo), afterMode);
});

test("the fingerprint is the same for the same tree in two clones", () => {
  const repo = makeRepo();
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  git(repo.base, "clone", "-q", repo.remote, "clone");
  assert.equal(describeCommit(`${repo.base}/clone`, repo.head()).fingerprint, fingerprintOf(repo));
});

test("treeFingerprint drops evidence/release.json and nothing else", () => {
  const release = { mode: "100644", blob: "a".repeat(40), path: "evidence/release.json" };
  const kept = [
    { mode: "100644", blob: "b".repeat(40), path: "docs/evidence/release.json" },
    { mode: "100644", blob: "c".repeat(40), path: "evidence/notes.json" },
    { mode: "100644", blob: "d".repeat(40), path: "evidencex/release.json" },
  ];
  assert.equal(treeFingerprint([release, ...kept]), treeFingerprint(kept));
  for (const entry of kept) {
    assert.notEqual(treeFingerprint(kept), treeFingerprint(kept.filter((other) => other !== entry)), entry.path);
  }
});

test("gateDigest covers the listed prefixes and the scripts object only", () => {
  const repo = makeRepo();
  const baseline = describeCommit(repo.root, repo.head()).gateDigest;
  put(repo.root, "src/other.mjs", "export {};\n");
  repo.commit("outside the prefixes");
  assert.equal(describeCommit(repo.root, repo.head()).gateDigest, baseline);
  put(repo.root, "tests/tools/gate/extra.mjs", "export {};\n");
  repo.commit("inside a prefix");
  const afterTool = describeCommit(repo.root, repo.head()).gateDigest;
  assert.notEqual(afterTool, baseline);
  const manifest = JSON.parse(git(repo.root, "show", "HEAD:package.json"));
  manifest.scripts.check = "node evil.mjs";
  put(repo.root, "package.json", `${JSON.stringify(manifest)}\n`);
  repo.commit("scripts");
  assert.notEqual(describeCommit(repo.root, repo.head()).gateDigest, afterTool);
});

test("the gateDigest changes when only the executable bit of a hook flips", () => {
  const repo = makeRepo();
  const baseline = describeCommit(repo.root, repo.head()).gateDigest;
  git(repo.root, "update-index", "--chmod=-x", ".githooks/pre-push");
  git(repo.root, "commit", "-q", "-m", "unexec");
  assert.notEqual(describeCommit(repo.root, repo.head()).gateDigest, baseline);
});

test("a tree without the process-tooling ownership file has no digest", () => {
  const repo = makeRepo();
  git(repo.root, "rm", "-q", "openspec/ownership/process-tooling.json");
  git(repo.root, "commit", "-q", "-m", "drop");
  assert.throws(() => describeCommit(repo.root, repo.head()), /process-tooling\.json is missing/);
});

test("prefixes are normalized like the ownership loader does", () => {
  assert.equal(normalizePrefix("./tests/tools/gate/**"), "tests/tools/gate");
  assert.equal(normalizePrefix(".githooks/"), ".githooks");
  assert.equal(gateDigestOf([], [], {}), gateDigestOf([], ["x"], {}));
});

test("treeEntries lists mode, blob and path sorted by path", () => {
  const repo = makeRepo();
  const entries = treeEntries(repo.root, repo.head());
  const paths = entries.map((entry) => entry.path);
  assert.deepEqual(paths, [...paths].sort());
  assert.ok(entries.every((entry) => /^\d{6}$/.test(entry.mode) && /^[0-9a-f]{40}$/.test(entry.blob)));
});
