import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bufferIo } from "../tools/gate/cli.mjs";
import { main } from "../tools/gate/merge.mjs";
import { writeSection } from "../tools/gate/record.mjs";
import { CHECK_STEPS } from "../tools/gate/verify.mjs";
import { OWNER_MERGE, git, makeRepo, put } from "./helpers.mjs";

const passing = (name) => ({ name, total: 3, failed: 0, skipped: 0 });

function pullRequest({ ownerMerge = OWNER_MERGE, edit = { "src/app.mjs": "export const answer = 43;\n" } } = {}) {
  const repo = makeRepo({ ownerMerge });
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  git(repo.root, "checkout", "-q", "-b", "feat/x");
  for (const [path, content] of Object.entries(edit)) put(repo.root, path, content);
  repo.commit("the change");
  return repo;
}

const record = (repo) => writeSection({
  cwd: repo.root, commit: repo.head(), state: repo.state, section: "check", entries: CHECK_STEPS.map(passing), env: {},
});

async function merge(repo, { bootstrapCheck = () => [] } = {}) {
  const calls = [];
  const view = { headRefOid: repo.head(), headRefName: "feat/x", baseRefName: "main", files: [] };
  const gh = (args) => {
    calls.push(args);
    return args[1] === "view" ? JSON.stringify(view) : "merged\n";
  };
  const io = bufferIo({ env: { GATE_ACCOUNT_HOME: repo.account }, cwd: repo.root });
  const code = await main(["7"], io, { gh, bootstrapCheck });
  return { code, calls, io, mergeCalls: calls.filter((args) => args[1] === "merge") };
}

test("a pull request that touches the owner-merge list exits 4 whatever the record says", async () => {
  const repo = pullRequest({ edit: { "tests/tools/gate/extra.mjs": "export {};\n" } });
  record(repo);
  const { code, io, mergeCalls } = await merge(repo);
  assert.equal(code, 4);
  assert.match(io.stderr(), /merged by the owner[\s\S]*tests\/tools\/gate\/extra\.mjs/);
  assert.equal(mergeCalls.length, 0);
});

test("the owner-merge list comes from the base tip, so a pull request cannot narrow it", async () => {
  const repo = pullRequest({ edit: { "openspec/ownership/_lists.json": `${JSON.stringify({ handoff: [], ownerMerge: [] })}\n` } });
  const { code, io } = await merge(repo);
  assert.equal(code, 4);
  assert.match(io.stderr(), /openspec\/ownership\/_lists\.json/);
});

test("a covered pull request is merged with squash and match-head-commit", async () => {
  const repo = pullRequest();
  record(repo);
  const { code, mergeCalls, io } = await merge(repo);
  assert.equal(code, 0, io.stderr());
  assert.deepEqual(mergeCalls, [["pr", "merge", "7", "--squash", "--match-head-commit", repo.head()]]);
});

test("no record for the head refuses the merge", async () => {
  const repo = pullRequest();
  const { code, io, mergeCalls } = await merge(repo);
  assert.equal(code, 1);
  assert.match(io.stderr(), /no record covers the head[\s\S]*no record covers this tree/);
  assert.equal(mergeCalls.length, 0);
});

test("a stale record refuses the merge: the head moved after the record", async () => {
  const repo = pullRequest();
  record(repo);
  put(repo.root, "src/app.mjs", "export const answer = 44;\n");
  repo.commit("moved");
  const { code, mergeCalls } = await merge(repo);
  assert.equal(code, 1);
  assert.equal(mergeCalls.length, 0);
});

test("a base tip that is not an ancestor of the head asks to update the branch", async () => {
  const repo = pullRequest();
  record(repo);
  git(repo.root, "checkout", "-q", "main");
  put(repo.root, "src/other.mjs", "export {};\n");
  repo.commit("main moved");
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  git(repo.root, "checkout", "-q", "feat/x");
  const { code, io, mergeCalls } = await merge(repo);
  assert.equal(code, 1);
  assert.match(io.stderr(), /update the branch from the base, then run npm run check again/);
  assert.equal(mergeCalls.length, 0);
});

test("the prefix guard of the base tip can refuse the diff", async () => {
  const repo = pullRequest({ edit: { "src/outside.mjs": "export {};\n" } });
  record(repo);
  const { code, io, mergeCalls } = await merge(repo);
  assert.equal(code, 1);
  assert.match(io.stderr(), /prefix guard refuses this diff[\s\S]*outside the slice/);
  assert.equal(mergeCalls.length, 0);
});

test("a change of the gate scripts moves the gateDigest and is the owner's even off the list", async () => {
  const repo = pullRequest({
    ownerMerge: [".githooks/**"],
    edit: { "package.json": `${JSON.stringify({ name: "fixture", version: "1.0.0", type: "module", scripts: { test: "node --test", extra: "node -e 0" } })}\n` },
  });
  record(repo);
  const { code, io, mergeCalls } = await merge(repo);
  assert.equal(code, 4);
  assert.match(io.stderr(), /changes what a green record means/);
  assert.equal(mergeCalls.length, 0);
});

test("a failing bootstrap check stops the merge before gh is asked anything", async () => {
  const repo = pullRequest();
  record(repo);
  const { code, calls, io } = await merge(repo, { bootstrapCheck: () => ["core.hooksPath is not .githooks"] });
  assert.equal(code, 1);
  assert.match(io.stderr(), /bootstrap:check fails[\s\S]*core\.hooksPath/);
  assert.deepEqual(calls, []);
});

test("a bad argument is a usage error", async () => {
  const io = bufferIo();
  assert.equal(await main(["seven"], io), 64);
  assert.equal(await main([], io), 64);
});

test("the hook and merge call the same verify through one module, never directly", () => {
  const source = (name) => readFileSync(new URL(`../tools/gate/${name}`, import.meta.url), "utf8");
  for (const name of ["pre-push.mjs", "merge.mjs"]) {
    assert.match(source(name), /import \{[^}]*\bverdictWith\b[^}]*\} from "\.\/verdict\.mjs"/);
    assert.doesNotMatch(source(name), /from "\.\/verify\.mjs"/);
  }
  assert.match(source("verdict.mjs"), /tooling\.verify\(/);
});
