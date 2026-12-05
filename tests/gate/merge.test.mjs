import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bufferIo } from "../tools/gate/cli.mjs";
import { main as usageMain } from "../tools/gate/merge.mjs";
import { main as readyUsageMain } from "../tools/gate/merge-ready.mjs";
import { writeSection } from "../tools/gate/record.mjs";
import { CHECK_STEPS } from "../tools/gate/verify.mjs";
import { OWNER_MERGE, checkoutModule, git, makeRepo, put, weaken } from "./helpers.mjs";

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

async function merge(repo, { bootstrapCheck = () => [], view = {}, module = "merge.mjs" } = {}) {
  const calls = [];
  const read = { headRefOid: repo.head(), headRefName: "feat/x", baseRefName: "main", isCrossRepository: false, ...view };
  const gh = (args) => {
    calls.push(args);
    return args[1] === "view" ? JSON.stringify(read) : "merged\n";
  };
  const io = bufferIo({ env: { GATE_ACCOUNT_HOME: repo.account }, cwd: repo.root });
  const { main } = await checkoutModule(repo, module);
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

test("a pull request that moves an owner-merge file out of the list is refused: the old path counts", async () => {
  const repo = makeRepo({ extra: { "tests/tools/gate/extra.mjs": "export const kept = true;\n".repeat(6) } });
  git(repo.root, "config", "diff.renames", "true");
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  git(repo.root, "checkout", "-q", "-b", "feat/x");
  git(repo.root, "mv", "tests/tools/gate/extra.mjs", "src/extra.mjs");
  repo.commit("move the file out of the list");
  record(repo);
  const { code, io, mergeCalls } = await merge(repo);
  assert.equal(code, 4);
  assert.match(io.stderr(), /merged by the owner[\s\S]*tests\/tools\/gate\/extra\.mjs/);
  assert.equal(mergeCalls.length, 0);
});

test("a covered pull request is merged with squash and match-head-commit", async () => {
  const repo = pullRequest();
  record(repo);
  const { code, mergeCalls, io } = await merge(repo);
  assert.equal(code, 0, io.stderr());
  assert.deepEqual(mergeCalls, [["pr", "merge", "7", "--squash", "--match-head-commit", repo.head()]]);
});

test("the tooling and the owner-merge list come from the branch that the pull request targets", async () => {
  const repo = makeRepo({ ownerMerge: [] });
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  git(repo.root, "checkout", "-q", "-b", "release");
  put(repo.root, "openspec/ownership/_lists.json", `${JSON.stringify({ handoff: [], ownerMerge: ["src/**"] })}\n`);
  repo.commit("release guards src");
  git(repo.root, "push", "-q", "--no-verify", "origin", "release");
  git(repo.root, "checkout", "-q", "-b", "feat/x");
  put(repo.root, "src/app.mjs", "export const answer = 43;\n");
  repo.commit("the change");
  record(repo);
  const { code, io, mergeCalls } = await merge(repo, { view: { baseRefName: "release" } });
  assert.equal(code, 4);
  assert.match(io.stderr(), /src\/app\.mjs/);
  assert.equal(mergeCalls.length, 0);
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

function weakenedBranch({ ownerMerge, path, pattern, replacement }) {
  const repo = makeRepo({ ownerMerge });
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  git(repo.root, "checkout", "-q", "-b", "feat/x");
  weaken(repo, path, pattern, replacement);
  repo.commit("weaken the gate");
  record(repo);
  return repo;
}

test("a merge logic that the branch weakens in its own checkout cannot approve it: the logic comes from the base tip", async () => {
  const repo = weakenedBranch({ ownerMerge: [".githooks/**"], path: "tests/tools/gate/merge-run.mjs", pattern: /if \(gateMoved\)/, replacement: "if (false)" });
  const { code, io, mergeCalls } = await merge(repo);
  assert.equal(code, 4);
  assert.match(io.stderr(), /changes what a green record means/);
  assert.equal(mergeCalls.length, 0);
});

test("an owner-merge matcher that the branch weakens in its own checkout cannot hide its own change", async () => {
  const repo = weakenedBranch({
    ownerMerge: OWNER_MERGE,
    path: "tests/tools/gate/owner-merge.mjs",
    pattern: "export function ownerMergeHits(patterns, paths) {",
    replacement: "export function ownerMergeHits() {\n  return [];\n}\n\nfunction unusedHits(patterns, paths) {",
  });
  const { code, io, mergeCalls } = await merge(repo);
  assert.equal(code, 4);
  assert.match(io.stderr(), /merged by the owner:\n {2}tests\/tools\/gate\/owner-merge\.mjs/);
  assert.equal(mergeCalls.length, 0);
});

test("a changed path with a line terminator in its name still matches a double star entry", async () => {
  const repo = pullRequest({ edit: { ".githooks/evil\nname": "#!/bin/sh\n" } });
  record(repo);
  const { code, io, mergeCalls } = await merge(repo);
  assert.equal(code, 4);
  assert.match(io.stderr(), /merged by the owner:\n {2}\.githooks\/evil\nname/);
  assert.equal(mergeCalls.length, 0);
});

test("a double star folder entry matches a file directly in the folder", async () => {
  const repo = pullRequest({ ownerMerge: ["tests/**/x.mjs"], edit: { "tests/x.mjs": "export {};\n" } });
  record(repo);
  const { code, io, mergeCalls } = await merge(repo);
  assert.equal(code, 4);
  assert.match(io.stderr(), /merged by the owner:\n {2}tests\/x\.mjs/);
  assert.equal(mergeCalls.length, 0);
});

test("an owner-merge list with nested braces exits 4 and merges nothing", async () => {
  const repo = pullRequest({ ownerMerge: ["package.json", "a{b,{c,d}}e"] });
  record(repo);
  const { code, io, mergeCalls } = await merge(repo);
  assert.equal(code, 4);
  assert.match(io.stderr(), /nested or unbalanced braces: a\{b,\{c,d\}\}e/);
  assert.equal(mergeCalls.length, 0);
});

test("a pull request from a fork exits 4 and is never merged", async () => {
  const repo = pullRequest();
  record(repo);
  const { code, calls, io, mergeCalls } = await merge(repo, { view: { isCrossRepository: true } });
  assert.equal(code, 4);
  assert.match(io.stderr(), /comes from a fork and is merged by the owner/);
  assert.deepEqual(calls.map((args) => args.slice(0, 2).join(" ")), ["pr view"]);
  assert.equal(mergeCalls.length, 0);
});

test("a view that does not say whether the head is a fork is treated as a fork", async () => {
  const repo = pullRequest();
  record(repo);
  const { code, mergeCalls } = await merge(repo, { view: { isCrossRepository: undefined } });
  assert.equal(code, 4);
  assert.equal(mergeCalls.length, 0);
});

test("a failing bootstrap check stops the merge before anything is verified or merged", async () => {
  const repo = pullRequest();
  record(repo);
  const { code, calls, io } = await merge(repo, { bootstrapCheck: () => ["core.hooksPath is not .githooks"] });
  assert.equal(code, 1);
  assert.match(io.stderr(), /bootstrap:check fails[\s\S]*core\.hooksPath/);
  assert.deepEqual(calls.map((args) => args.slice(0, 2).join(" ")), ["pr view"]);
});

test("a bad argument is a usage error", async () => {
  const io = bufferIo();
  assert.equal(await usageMain(["seven"], io), 64);
  assert.equal(await usageMain([], io), 64);
});

test("the hook and merge call the same verify through one module, never directly", () => {
  const source = (name) => readFileSync(new URL(`../tools/gate/${name}`, import.meta.url), "utf8");
  for (const name of ["pre-push-run.mjs", "merge-run.mjs"]) {
    assert.match(source(name), /import \{[^}]*\bverdictOf\b[^}]*\} from "\.\/verdict\.mjs"/);
    assert.doesNotMatch(source(name), /from "\.\/verify\.mjs"/);
  }
  assert.match(source("verdict.mjs"), /\bverify\(/);
});

test("merge-ready makes every check of merge and never merges", async () => {
  const repo = pullRequest();
  record(repo);
  const { code, io, mergeCalls } = await merge(repo, { module: "merge-ready.mjs" });
  assert.equal(code, 0, io.stderr());
  assert.deepEqual(mergeCalls, []);
  assert.match(io.stdout(), /^ready: pull request 7 at [0-9a-f]{40} passes every check that the merge makes\n$/);
});

test("merge-ready refuses exactly what merge refuses, with the same message", async () => {
  const uncovered = pullRequest();
  const ownerMerge = pullRequest({ edit: { "tests/tools/gate/extra.mjs": "export {};\n" } });
  record(ownerMerge);
  for (const repo of [uncovered, ownerMerge]) {
    const asMerge = await merge(repo);
    const asReady = await merge(repo, { module: "merge-ready.mjs" });
    assert.notEqual(asReady.code, 0);
    assert.equal(asReady.code, asMerge.code);
    assert.equal(asReady.io.stderr(), asMerge.io.stderr());
    assert.equal(asReady.mergeCalls.length, 0);
  }
});

test("merge-ready names its own usage", async () => {
  const io = bufferIo();
  assert.equal(await readyUsageMain([], io), 64);
  assert.match(io.stderr(), /usage: npm run merge-ready -- <pull request number>/);
});
