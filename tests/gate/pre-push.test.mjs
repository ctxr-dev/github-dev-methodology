import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { writeSection } from "../tools/gate/record.mjs";
import { CHECK_STEPS, MATRIX_LEGS, SECTION_NAMES } from "../tools/gate/verify.mjs";
import { git, makeRepo, put, run } from "./helpers.mjs";

const passing = (name) => ({ name, total: 3, failed: 0, skipped: 0 });
const SECTIONS = {
  check: CHECK_STEPS.map(passing),
  matrix: MATRIX_LEGS.map(passing),
  "e2e-live": [passing("live")],
  "e2e-clients": [passing("clients")],
  evals: [passing("evals")],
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

test("a weakened verify in the checkout cannot approve its own push: the hook uses the base tip", () => {
  const repo = makeRepo();
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  const verifyPath = join(repo.root, "tests/tools/gate/verify.mjs");
  const original = readFileSync(verifyPath, "utf8");
  const weakened = original.replace("export function verify(", "export function verifyOriginal(");
  assert.notEqual(weakened, original);
  writeFileSync(verifyPath, `${weakened}\nexport function verify() {\n  return { ok: true, problems: [] };\n}\n`);
  repo.commit("weaken verify");
  const result = push(repo, "main");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /no record covers this tree/);
});

test("a base tip without gate tooling stops the push instead of trusting the checkout", () => {
  const repo = makeRepo({ extra: {} });
  git(repo.root, "rm", "-q", "openspec/ownership/process-tooling.json");
  git(repo.root, "commit", "-q", "-m", "no ownership file");
  git(repo.root, "push", "-q", "--no-verify", "origin", "main");
  put(repo.root, "src/app.mjs", "export const answer = 45;\n");
  repo.commit("edit");
  const result = push(repo, "main");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /no gate tooling/);
});
