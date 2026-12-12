import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { writeSection } from "../tools/gate/record.mjs";
import { CHECK_STEPS, CLIENTS, MATRIX_ENTRIES, SECTION_NAMES } from "../tools/gate/verify.mjs";
import { git, makeRepo, put, run, weaken } from "./helpers.mjs";

const passing = (name) => ({ name, total: 3, failed: 0, skipped: 0 });
const SECTIONS = {
  check: CHECK_STEPS.map(passing),
  matrix: MATRIX_ENTRIES.map(passing),
  "e2e-live": [passing("live")],
  "e2e-clients": CLIENTS.map(passing),
  evals: CLIENTS.map(passing),
};

function seededRepo() {
  const repo = makeRepo();
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  put(repo.root, "src/app.mjs", "export const answer = 43;\n");
  repo.commit("edit");
  return repo;
}

const push = (repo, ...refspec) => run(repo.root, "git", ["push", "origin", ...refspec], { GATE_ACCOUNT_HOME: repo.account });

const record = (repo, ...sections) => sections.forEach((section) => writeSection({
  cwd: repo.root, commit: repo.head(), state: repo.state, section, entries: SECTIONS[section], env: {},
}));

test("a push of main is refused while no record covers the tree", () => {
  const repo = seededRepo();
  const result = push(repo, "main");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /refused refs\/heads\/main: no gate record covers this commit[\s\S]*no record covers this tree/);
});

test("the push is accepted once npm run check has recorded the tree", () => {
  const repo = seededRepo();
  record(repo, "check");
  const result = push(repo, "main");
  assert.equal(result.status, 0, result.stderr);
});

test("a stale record is refused: a commit after the record changes the tree", () => {
  const repo = seededRepo();
  record(repo, "check");
  put(repo.root, "src/app.mjs", "export const answer = 44;\n");
  repo.commit("edit after the record");
  const result = push(repo, "main");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /no record covers this tree/);
});

test("a record with a failed step is refused", () => {
  const repo = seededRepo();
  writeSection({
    cwd: repo.root,
    commit: repo.head(),
    state: repo.state,
    section: "check",
    entries: CHECK_STEPS.map((name) => (name === "unit" ? { name, total: 3, failed: 1, skipped: 0 } : passing(name))),
    env: {},
  });
  const result = push(repo, "main");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /check: unit: 1 failed/);
});

test("feat/v2 is gated too, and a WIP or backup branch is free", () => {
  const repo = seededRepo();
  assert.notEqual(push(repo, "HEAD:refs/heads/feat/v2").status, 0);
  assert.equal(push(repo, "HEAD:refs/heads/wip/backup").status, 0);
});

test("a tag v* needs all five sections: the check section alone is refused", () => {
  const repo = seededRepo();
  record(repo, "check");
  git(repo.root, "tag", "v1.0.0");
  const refused = push(repo, "refs/tags/v1.0.0");
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /matrix: no section in the record/);
  record(repo, ...SECTION_NAMES);
  assert.equal(push(repo, "refs/tags/v1.0.0").status, 0);
});

test("an annotated tag is judged by the commit it points at", () => {
  const repo = seededRepo();
  record(repo, ...SECTION_NAMES);
  git(repo.root, "tag", "-a", "v1.1.0", "-m", "release");
  assert.equal(push(repo, "refs/tags/v1.1.0").status, 0);
});

function weakenVerify(repo) {
  weaken(repo, "tests/tools/gate/verify.mjs", "export function verify(", "export function verifyOriginal(");
  appendFileSync(join(repo.root, "tests/tools/gate/verify.mjs"), "\nexport function verify() {\n  return { ok: true, problems: [] };\n}\n");
}

test("a weakened verify in the checkout cannot approve its own push: the hook uses the base tip", () => {
  const repo = makeRepo();
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  weakenVerify(repo);
  repo.commit("weaken verify");
  const result = push(repo, "main");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /no record covers this tree/);
});

test("a list of gated refs that the checkout empties cannot let its own push through: the list comes from the base tip", () => {
  const repo = makeRepo();
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  weaken(repo, "tests/tools/gate/gated-refs.mjs", /const GATED_REFS = \[.*\];/, "const GATED_REFS = [];");
  repo.commit("gate no ref");
  const result = push(repo, "main");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /refused refs\/heads\/main: no gate record covers this commit/);
});

test("the tooling comes from the remote tip of the ref that is pushed, not from the default branch", () => {
  const repo = makeRepo();
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  git(repo.root, "checkout", "-q", "-b", "feat/v2");
  git(repo.root, "push", "-q", "--no-verify", "origin", "feat/v2");
  git(repo.root, "checkout", "-q", "main");
  weakenVerify(repo);
  repo.commit("main weakens verify");
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  git(repo.root, "checkout", "-q", "feat/v2");
  put(repo.root, "src/app.mjs", "export const answer = 43;\n");
  repo.commit("edit on feat/v2");
  const result = push(repo, "feat/v2");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /refused refs\/heads\/feat\/v2/);
});

test("a ref that is new takes the tooling from the default branch", () => {
  const repo = makeRepo();
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  weakenVerify(repo);
  repo.commit("local weakening");
  const result = push(repo, "HEAD:refs/heads/feat/v2");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /refused refs\/heads\/feat\/v2: no gate record covers this commit/);
});

test("one push with several refs is judged ref by ref", () => {
  const repo = seededRepo();
  record(repo, "check");
  git(repo.root, "tag", "v2.0.0");
  const result = push(repo, "main", "refs/tags/v2.0.0");
  assert.notEqual(result.status, 0);
  assert.doesNotMatch(result.stderr, /refused refs\/heads\/main/);
  assert.match(result.stderr, /refused refs\/tags\/v2\.0\.0[\s\S]*matrix: no section in the record/);
});

function repoWithoutTooling() {
  const repo = makeRepo();
  git(repo.root, "rm", "-q", "openspec/ownership/process-tooling.json");
  git(repo.root, "commit", "-q", "-m", "no ownership file");
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  put(repo.root, "src/app.mjs", "export const answer = 45;\n");
  repo.commit("edit");
  return repo;
}

test("a base tip without gate tooling stops the push instead of trusting the checkout", () => {
  const result = push(repoWithoutTooling(), "main");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /no gate tooling/);
});

test("a base tip without gate tooling still lets a WIP branch through", () => {
  assert.equal(push(repoWithoutTooling(), "HEAD:refs/heads/wip/backup").status, 0);
});

test("with no base tip at all a gated ref is refused and a WIP branch is free", () => {
  const repo = makeRepo();
  const refused = push(repo, "main");
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /no base tip[\s\S]*fetch origin first/);
  assert.equal(push(repo, "HEAD:refs/heads/wip/backup").status, 0);
});

test("a spoofed local origin/main cannot be the base of a new ref: origin is fetched first", () => {
  const repo = seededRepo();
  weakenVerify(repo);
  repo.commit("weaken verify");
  git(repo.root, "update-ref", "refs/remotes/origin/main", "HEAD");
  for (const target of ["refs/tags/v9.9.9", "refs/heads/feat/v2"]) {
    const result = push(repo, `HEAD:${target}`);
    assert.notEqual(result.status, 0, target);
    assert.match(result.stderr, new RegExp(`refused ${target.replace(/\./g, "\\.")}`));
  }
});

test("a new gated ref is refused when origin cannot be fetched", () => {
  const repo = seededRepo();
  git(repo.root, "update-ref", "refs/remotes/origin/main", "HEAD");
  git(repo.root, "config", "remote.origin.pushurl", repo.remote);
  git(repo.root, "config", "remote.origin.url", join(repo.base, "missing.git"));
  const result = push(repo, "HEAD:refs/tags/v9.9.9");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /no base tip[\s\S]*fetch origin first/);
});

function brokenWipRepo() {
  const repo = seededRepo();
  git(repo.root, "checkout", "-q", "-b", "wip/broken");
  appendFileSync(join(repo.root, "tests/tools/gate/verify.mjs"), "\n;;)\n");
  repo.commit("broken gate file");
  assert.equal(push(repo, "wip/broken").status, 0);
  return repo;
}

test("a WIP ref whose remote tip holds a broken gate file can still be fast-forwarded, force-pushed and deleted", () => {
  const repo = brokenWipRepo();
  put(repo.root, "src/app.mjs", "export const answer = 50;\n");
  repo.commit("fast-forward");
  assert.equal(push(repo, "wip/broken").status, 0);
  git(repo.root, "commit", "-q", "--amend", "-m", "rewritten");
  assert.equal(push(repo, "--force", "wip/broken").status, 0);
  assert.equal(push(repo, "--delete", "wip/broken").status, 0);
});

test("a gated ref whose remote tip holds a broken gate file is still refused", () => {
  const repo = seededRepo();
  git(repo.root, "checkout", "-q", "-b", "feat/v2");
  appendFileSync(join(repo.root, "tests/tools/gate/verify.mjs"), "\n;;)\n");
  repo.commit("broken gate file");
  git(repo.root, "push", "-q", "--no-verify", "origin", "feat/v2");
  put(repo.root, "src/app.mjs", "export const answer = 51;\n");
  repo.commit("next");
  const result = push(repo, "feat/v2");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /SyntaxError|Unexpected token/);
});
