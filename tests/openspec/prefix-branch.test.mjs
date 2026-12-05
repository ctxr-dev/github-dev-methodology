import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { check } from "../tools/openspec/guards/prefix.mjs";
import { commitAll, git, makeRepo, ownershipFiles, writeTree } from "./tree-fixtures.mjs";

const OWNERS = {
  doctor: { wave: 2, prefixes: ["tests/doctor"] },
  contribute: { wave: 4, prefixes: ["tests/contribute-core"] },
  "contribute-fix-back": { wave: 4, prefixes: ["tests/contribute-fix-back"] },
  "process-tooling": { wave: -1, prefixes: ["tests/openspec", "openspec/ownership"] },
  "w0-a": { wave: 0, prefixes: ["tests/fixtures/live/api"] },
};

const BASE_FILES = {
  ...ownershipFiles(OWNERS),
  "tests/doctor/a.txt": "a\n",
  "tests/contribute-core/a.txt": "a\n",
  "tests/contribute-fix-back/a.txt": "a\n",
  "tests/openspec/a.txt": "a\n",
  "tests/fixtures/live/api/a.json": "{}\n",
  "src/outside.txt": "o\n",
};

const REMEDY = "name the branch <type>/<change-id> or <type>/<change-id>-<suffix> with an id from openspec/ownership, or chore/ownership-<suffix> for a change under openspec/ownership only";
const notTyped = (branch) => `branch ${branch} is not <type>/<name>: ${REMEDY}`;
const noChange = (branch, rest) => `branch ${branch} names no change: openspec/ownership/${rest}.json does not exist at main and no id in openspec/ownership equals ${rest} or starts it before a dash; ${REMEDY}`;
const outside = (path, id) => `${path}: outside the prefixes of ${id} in openspec/ownership/${id}.json at main`;
const ownershipOutside = (path) => `${path}: a chore/ownership-* branch may change only files under openspec/ownership/`;
const ownershipEmpty = (branch) => `branch ${branch} changes nothing: a chore/ownership-* branch must change files under openspec/ownership/`;

const changed = (...paths) => Object.fromEntries(paths.map((path) => [path, `${path} changed\n`]));
const run = (root, options = {}) => check({ root, base: "main", ...options });

function branchWork(t, branch, files) {
  const root = makeRepo(t, BASE_FILES);
  git(root, "checkout", "-q", "-b", branch);
  writeTree(root, files);
  commitAll(root, "work");
  return root;
}

test("a suffixed branch is checked against the longest ownership id that equals the rest of its name or is followed by a dash", async (t) => {
  const root = branchWork(t, "work", changed("src/outside.txt"));
  const cases = {
    "fix/doctor": "doctor",
    "fix/doctor-r1": "doctor",
    "docs/process-tooling-d768": "process-tooling",
    "fix/contribute-r1": "contribute",
    "fix/contribute-fixer": "contribute",
    "fix/contribute-fix-back": "contribute-fix-back",
    "fix/contribute-fix-back-r1b": "contribute-fix-back",
    "chore/w0-a-a-b": "w0-a",
  };
  for (const [branch, id] of Object.entries(cases)) {
    assert.deepEqual(await run(root, { branch }), [outside("src/outside.txt", id)], branch);
  }
});

test("a suffixed branch that stays inside the prefixes of its change passes", async (t) => {
  const root = branchWork(t, "work", changed("tests/doctor/b.txt"));
  for (const branch of ["fix/doctor", "fix/doctor-r1", "fix/doctor-r1-b"]) assert.deepEqual(await run(root, { branch }), [], branch);
});

test("an id that starts a longer id does not take the branch of the longer id, and the longer id does not take the shorter branch", async (t) => {
  const root = branchWork(t, "work", changed("tests/contribute-core/b.txt", "tests/contribute-fix-back/b.txt"));
  assert.deepEqual(await run(root, { branch: "fix/contribute-fix-back-r1b" }), [outside("tests/contribute-core/b.txt", "contribute-fix-back")]);
  assert.deepEqual(await run(root, { branch: "fix/contribute-r1" }), [outside("tests/contribute-fix-back/b.txt", "contribute")]);
});

test("a branch whose name fits no ownership id is refused whatever it changes, and the finding names the missing ownership file", async (t) => {
  const root = branchWork(t, "work", changed("tests/doctor/b.txt"));
  const cases = {
    "fix/ghost": "ghost",
    "feat/ghost-r1": "ghost-r1",
    "fix/w0-ab": "w0-ab",
    "fix/doctors": "doctors",
    "fix/Doctor-r1": "Doctor-r1",
    "fix/-doctor": "-doctor",
    "integration/wave-2": "wave-2",
    "chore/archive-doctor": "archive-doctor",
  };
  for (const [branch, rest] of Object.entries(cases)) assert.deepEqual(await run(root, { branch }), [noChange(branch, rest)], branch);
});

test("a branch whose name fits no ownership id is refused when it changes nothing", async (t) => {
  const root = makeRepo(t, BASE_FILES);
  git(root, "checkout", "-q", "-b", "fix/ghost");
  assert.deepEqual(await run(root), [noChange("fix/ghost", "ghost")]);
});

test("a base tip without ownership files refuses every branch name", async (t) => {
  const root = makeRepo(t, { "src/outside.txt": "o\n" });
  git(root, "checkout", "-q", "-b", "fix/doctor");
  writeTree(root, changed("src/outside.txt"));
  commitAll(root, "work");
  assert.deepEqual(await run(root), [noChange("fix/doctor", "doctor")]);
});

test("a branch name that is not <type>/<name> is refused", async (t) => {
  const root = branchWork(t, "work", changed("tests/doctor/b.txt"));
  for (const branch of ["main", "doctor", "HEAD", "fix/", "/doctor"]) {
    assert.deepEqual(await run(root, { branch }), [notTyped(branch)], branch);
  }
});

test("the suffixed branch name is read from the checkout when it is not passed", async (t) => {
  const root = branchWork(t, "fix/doctor-r1", changed("src/outside.txt"));
  assert.deepEqual(await check({ root, base: "main" }), [outside("src/outside.txt", "doctor")]);
});

test("a chore/ownership branch that changes only files under openspec/ownership passes", async (t) => {
  const root = branchWork(t, "chore/ownership-doctor-mutation-table", changed("openspec/ownership/doctor.json", "openspec/ownership/_lists.json", "openspec/ownership/new-change.json"));
  assert.deepEqual(await run(root), []);
});

test("a chore/ownership branch is refused for each changed path outside openspec/ownership, and every such path is named", async (t) => {
  const root = branchWork(t, "chore/ownership-x", changed("openspec/ownership/doctor.json", "tests/doctor/b.txt", "docs/note.md", "openspec/ownershipx/a.json", "openspec/ownership.json"));
  assert.deepEqual(await run(root), [
    ownershipOutside("docs/note.md"),
    ownershipOutside("openspec/ownership.json"),
    ownershipOutside("openspec/ownershipx/a.json"),
    ownershipOutside("tests/doctor/b.txt"),
  ]);
});

test("a chore/ownership branch counts a deleted file and both paths of a rename", async (t) => {
  const root = makeRepo(t, BASE_FILES);
  git(root, "checkout", "-q", "-b", "chore/ownership-x");
  git(root, "rm", "-q", "src/outside.txt");
  mkdirSync(join(root, "docs"));
  git(root, "mv", "openspec/ownership/doctor.json", "docs/doctor.json");
  commitAll(root, "work");
  assert.deepEqual(await run(root), [ownershipOutside("docs/doctor.json"), ownershipOutside("src/outside.txt")]);
});

test("a chore/ownership branch with an empty diff is refused", async (t) => {
  const root = makeRepo(t, BASE_FILES);
  git(root, "checkout", "-q", "-b", "chore/ownership-x");
  assert.deepEqual(await run(root), [ownershipEmpty("chore/ownership-x")]);
});

test("the diff of a chore/ownership branch is read up to the head that is passed", async (t) => {
  const root = branchWork(t, "chore/ownership-x", changed("tests/doctor/b.txt"));
  const head = git(root, "rev-parse", "HEAD");
  git(root, "checkout", "-q", "main");
  assert.deepEqual(await run(root, { head, branch: "chore/ownership-x" }), [ownershipOutside("tests/doctor/b.txt")]);
});

test("only a chore branch whose name is ownership- and a suffix is an ownership branch", async (t) => {
  const root = branchWork(t, "work", changed("src/outside.txt"));
  const cases = {
    "chore/ownership-": "ownership-",
    "chore/ownership": "ownership",
    "fix/ownership-x": "ownership-x",
    "chore/ownerships-x": "ownerships-x",
    "docs/chore/ownership-x": "chore/ownership-x",
  };
  for (const [branch, rest] of Object.entries(cases)) assert.deepEqual(await run(root, { branch }), [noChange(branch, rest)], branch);
});
