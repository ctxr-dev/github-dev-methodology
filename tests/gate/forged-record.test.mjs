import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { recordFindings } from "../tools/release/integrity.mjs";
import { bufferIo } from "../tools/gate/cli.mjs";
import { RELEASE_RECORD, describeCommit } from "../tools/gate/fingerprint.mjs";
import { writeRelease } from "../tools/gate/record.mjs";
import { CHECK_STEPS, CLIENTS, MATRIX_ENTRIES } from "../tools/gate/verify.mjs";
import { checkoutModule, git, makeRepo, put } from "./helpers.mjs";

const FORGED_DIGEST = "cd".repeat(32);
const passing = (name) => ({ name, total: 1, failed: 0, skipped: 0 });

const completeRecord = ({ fingerprint }, gateDigest) => ({
  v: 1,
  fingerprint,
  gateDigest,
  at: "2026-12-01T10:00:00.000Z",
  node: "99.0.0",
  os: "linux",
  arch: "x64",
  check: CHECK_STEPS.map(passing),
  matrix: MATRIX_ENTRIES.map(passing),
  "e2e-live": [passing("live")],
  "e2e-clients": CLIENTS.map(passing),
  evals: CLIENTS.map(passing),
});

function pullRequest() {
  const repo = makeRepo();
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  git(repo.root, "checkout", "-q", "-b", "feat/x");
  put(repo.root, "src/app.mjs", "export const answer = 43;\n");
  repo.commit("the change");
  return repo;
}

function writeByHand(repo, gateDigest) {
  const tree = describeCommit(repo.root, repo.head());
  const folder = join(repo.state, "evidence");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${tree.fingerprint}.json`), JSON.stringify(completeRecord(tree, gateDigest)));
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

function committedRelease(gateDigest) {
  const repo = makeRepo();
  put(repo.root, RELEASE_RECORD, "{}\n");
  repo.commit("the release record");
  const tree = describeCommit(repo.root, repo.head());
  put(repo.root, RELEASE_RECORD, `${JSON.stringify(completeRecord(tree, gateDigest ?? tree.gateDigest))}\n`);
  repo.commit("the release record, complete");
  return repo;
}

test("a merge is refused when the record on disk has a gateDigest that the tree does not have", async () => {
  const repo = pullRequest();
  writeByHand(repo, FORGED_DIGEST);
  const { code, io, merges } = await merge(repo);
  assert.deepEqual(merges, []);
  assert.notEqual(code, 0);
  assert.match(io.stderr(), /gateDigest differs/);
});

test("a merge goes ahead on a hand-written record that reproduces the fingerprint and the gateDigest: the record guards against mistakes, not deliberate forging", async () => {
  const repo = pullRequest();
  writeByHand(repo, describeCommit(repo.root, repo.head()).gateDigest);
  const { code, merges } = await merge(repo);
  assert.equal(code, 0);
  assert.equal(merges.length, 1);
});

test("the release record of a tag is refused when its gateDigest is not the digest of the tagged tree", () => {
  const repo = committedRelease(FORGED_DIGEST);
  assert.match(recordFindings(repo.root).join("\n"), /gateDigest differs/);
});

test("the release record of a tag that reproduces the fingerprint and the gateDigest has no finding", () => {
  assert.deepEqual(recordFindings(committedRelease().root), []);
});

test("npm run record -- --release refuses a record whose gateDigest is not the digest of the tree", () => {
  const repo = pullRequest();
  writeByHand(repo, FORGED_DIGEST);
  assert.throws(() => writeRelease({ cwd: repo.root, state: repo.state, env: {} }), /gateDigest differs/);
});
