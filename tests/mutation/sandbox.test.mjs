import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { childEnv } from "./lib/env.mjs";
import { branchTree, snapshotTree } from "./lib/sandbox.mjs";
import { syntaxProblems } from "./lib/syntax.mjs";
import { tmpDir, writeTree } from "./helpers.mjs";

const SOURCE = { "a.mjs": "export const a = 1;\n", "deep/b.json": "{}\n", "node_modules/x/index.js": "x\n", "deep/node_modules/y.js": "y\n" };
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", env: childEnv(process.env) }).trim();

function realRepo(t, files, { ignore = "" } = {}) {
  const root = writeTree(tmpDir(t), { ...files, ".gitignore": `${ignore}\n` });
  git(root, "init", "-q");
  git(root, "-c", "user.name=t", "-c", "user.email=t@example.test", "add", "-A");
  git(root, "-c", "user.name=t", "-c", "user.email=t@example.test", "commit", "-q", "-m", "fixture");
  return root;
}

test("a snapshot of a plain tree holds its files without the node_modules folders and stays frozen", (t) => {
  const root = writeTree(tmpDir(t), SOURCE);
  const snapshot = snapshotTree(root);
  t.after(snapshot.cleanup);
  assert.equal(readFileSync(join(snapshot.dir, "a.mjs"), "utf8"), "export const a = 1;\n");
  assert.equal(existsSync(join(snapshot.dir, "deep/b.json")), true);
  for (const path of ["node_modules", "deep/node_modules"]) assert.equal(existsSync(join(snapshot.dir, path)), false, path);
  writeFileSync(join(root, "a.mjs"), "export const a = 2;\n");
  assert.equal(readFileSync(join(snapshot.dir, "a.mjs"), "utf8"), "export const a = 1;\n");
});

test("a snapshot of a git tree holds the tracked files and the new ones, and leaves out the ignored ones and the deleted ones", (t) => {
  const root = realRepo(t, { "kept.mjs": "k\n", "gone.mjs": "g\n", "ignored.log": "i\n" }, { ignore: "*.log" });
  writeFileSync(join(root, "ignored.log"), "still ignored\n");
  writeFileSync(join(root, "fresh.mjs"), "f\n");
  writeFileSync(join(root, "kept.mjs"), "edited\n");
  execFileSync("rm", [join(root, "gone.mjs")]);
  const snapshot = snapshotTree(root);
  t.after(snapshot.cleanup);
  assert.equal(readFileSync(join(snapshot.dir, "kept.mjs"), "utf8"), "edited\n");
  assert.equal(existsSync(join(snapshot.dir, "fresh.mjs")), true);
  assert.equal(existsSync(join(snapshot.dir, "ignored.log")), false);
  assert.equal(existsSync(join(snapshot.dir, "gone.mjs")), false);
});

test("a snapshot is its own git repository with the files committed, and the real tree gets no git change", (t) => {
  const root = realRepo(t, { "a.mjs": "a\n" });
  const before = git(root, "rev-parse", "HEAD");
  const snapshot = snapshotTree(root);
  t.after(snapshot.cleanup);
  assert.equal(git(snapshot.dir, "status", "--porcelain"), "");
  assert.deepEqual(git(snapshot.dir, "ls-files").split("\n"), ["a.mjs", ".gitignore"].sort());
  assert.notEqual(git(snapshot.dir, "rev-parse", "HEAD"), "");
  assert.equal(git(root, "rev-parse", "HEAD"), before);
});

test("a branch is a full copy of the snapshot, so a planted change shows as an uncommitted change and no other branch sees it", (t) => {
  const snapshot = snapshotTree(writeTree(tmpDir(t), SOURCE));
  t.after(snapshot.cleanup);
  const first = branchTree(snapshot.dir);
  const second = branchTree(snapshot.dir);
  t.after(first.cleanup);
  t.after(second.cleanup);
  assert.notEqual(first.dir, second.dir);
  writeFileSync(join(first.dir, "a.mjs"), "export const a = 99;\n");
  assert.equal(git(first.dir, "status", "--porcelain"), "M a.mjs");
  assert.equal(git(second.dir, "status", "--porcelain"), "");
  assert.equal(readFileSync(join(snapshot.dir, "a.mjs"), "utf8"), "export const a = 1;\n");
});

test("cleanup removes the folder and may be called twice", (t) => {
  const snapshot = snapshotTree(writeTree(tmpDir(t), SOURCE));
  const branch = branchTree(snapshot.dir);
  branch.cleanup();
  branch.cleanup();
  snapshot.cleanup();
  assert.equal(existsSync(branch.dir), false);
  assert.equal(existsSync(snapshot.dir), false);
});

test("a snapshot of a missing root, of a root with no file and of a symlink is refused", (t) => {
  assert.throws(() => snapshotTree(join(tmpDir(t), "missing")), /does not exist/);
  const empty = tmpDir(t);
  mkdirSync(join(empty, "nothing"));
  assert.throws(() => snapshotTree(empty), /holds no file/);
  const linked = writeTree(tmpDir(t), { "real.mjs": "r\n" });
  symlinkSync(join(linked, "real.mjs"), join(linked, "link.mjs"));
  assert.throws(() => snapshotTree(linked), /symlink/);
});

test("a child environment drops the test context, the report path and the git variables that pick a repository", () => {
  const env = childEnv({ PATH: "/bin", NODE_TEST_CONTEXT: "child-v8", GATE_REPORT: "/r.json", GIT_DIR: "/x", GIT_WORK_TREE: "/y", GIT_INDEX_FILE: "/z", GIT_COMMON_DIR: "/c", GATE_STATE_DIR: "/state", KEEP: "1" });
  assert.deepEqual(env, { PATH: "/bin", GATE_STATE_DIR: "/state", KEEP: "1" });
});

test("a script that no longer parses and a JSON file that is no longer valid are named", (t) => {
  const dir = writeTree(tmpDir(t), { "ok.mjs": "export const a = 1;\n", "bad.mjs": "export const = ;\n", "ok.json": "{}", "bad.json": "{", "note.txt": "{" });
  const problems = syntaxProblems(dir, ["ok.mjs", "bad.mjs", "ok.json", "bad.json", "note.txt", "gone.mjs"]);
  assert.equal(problems.length, 2);
  assert.match(problems[0], /^bad\.mjs no longer parses: /);
  assert.match(problems[1], /^bad\.json is no longer valid JSON: /);
});

test("a shell script that no longer parses and a YAML file that is no longer valid are named", (t) => {
  const dir = writeTree(tmpDir(t), {
    "ok.sh": "#!/bin/sh\nif true; then\n  echo ok\nfi\n",
    "bad.sh": "#!/bin/sh\nif true; then\n  echo bad\n",
    "ok.yml": "name: ci\njobs:\n  build:\n    steps:\n      - run: make\n",
    "bad.yml": "name: ci\njobs:\n\tbuild: x\n",
    "ok.yaml": "key: value\n",
    "bad.yaml": 'name: "open\n',
    "note.txt": "if then",
  });
  const problems = syntaxProblems(dir, ["ok.sh", "bad.sh", "ok.yml", "bad.yml", "ok.yaml", "bad.yaml", "note.txt"]);
  assert.equal(problems.length, 3);
  assert.match(problems[0], /^bad\.sh no longer parses: .*syntax error/);
  assert.match(problems[1], /^bad\.yml is no longer valid YAML: line 3: a tab cannot indent a line/);
  assert.match(problems[2], /^bad\.yaml is no longer valid YAML: /);
});
