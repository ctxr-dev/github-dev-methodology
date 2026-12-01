import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { diffSize, runProof } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/proof.mjs";
import { removeProofTree } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { createGit } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/git.mjs";
import { writeFiles } from "../seams/lib/tmp.mjs";
import { git as plainGit, makeEnv } from "../worktrees/lib/env.mjs";

const ANSWER_TEST = (expected) => `import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { answer } from "../src/answer.mjs";\n\ntest("the answer", () => {\n  assert.equal(answer, ${expected});\n});\n`;
const FIX = { "src/answer.mjs": "export const answer = 42;\n", "tests/answer.test.mjs": ANSWER_TEST(42) };
const RED = Object.freeze({ ok: false, code: 1, output: "# tests 1\n# pass 0\n# fail 1\n" });
const GREEN = Object.freeze({ ok: true, code: 0, output: "ℹ tests 1\nℹ pass 1\nℹ fail 0\n" });

function setUp(t) {
  const world = makeEnv(t);
  const root = world.repo;
  writeFiles(root, { "package.json": '{"type":"module"}\n', "src/answer.mjs": "export const answer = 1;\n", "tests/old.test.mjs": 'import { test } from "node:test";\ntest("old", () => {});\n', "tests/helper/data.json": "{}\n" });
  plainGit(root, "add", "-A");
  plainGit(root, "commit", "-q", "-m", "base");
  const commit = (files, message = "change") => {
    writeFiles(root, files);
    plainGit(root, "add", "-A");
    plainGit(root, "commit", "-q", "-m", message);
    return plainGit(root, "rev-parse", "HEAD");
  };
  return { ...world, root, base: plainGit(root, "rev-parse", "HEAD"), commit, git: createGit({ exec: world.exec }) };
}

const listing = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join("/")).sort();

function fakePorts(answers, inspect = () => {}) {
  const calls = [];
  const removed = [];
  return {
    calls, removed,
    nodeTest: (dir) => {
      calls.push({ dir, files: listing(dir), seen: inspect(dir, calls.length) });
      const answer = answers[calls.length - 1];
      if (answer instanceof Error) throw answer;
      return answer;
    },
    removeTree: (path) => (removed.push(path), { removed: true }),
  };
}

const proveWith = (s, head, ports) => runProof({ git: s.git, cwd: s.root, base: s.base, head, home: s.home, nodeTest: ports.nodeTest, removeTree: ports.removeTree });
const proveReal = (s, head) => runProof({ git: s.git, cwd: s.root, base: s.base, head, home: s.home, nodeTest: s.exec.nodeTest, removeTree: (path) => removeProofTree(s.home, path) });

test("a fix with a test that fails on the base and passes on the head is proven with both lines recorded", (t) => {
  const s = setUp(t);
  const ports = fakePorts([RED, GREEN]);
  const proof = proveWith(s, s.commit(FIX), ports);
  assert.equal(proof.ok, true);
  assert.equal(proof.verdict, "proven");
  assert.deepEqual(proof.tests, ["tests/answer.test.mjs"]);
  assert.equal(proof.command, "node --test tests/answer.test.mjs");
  assert.deepEqual({ outcome: proof.red.outcome, tests: proof.red.tests, fail: proof.red.fail }, { outcome: "failed", tests: 1, fail: 1 });
  assert.deepEqual({ outcome: proof.green.outcome, tests: proof.green.tests, pass: proof.green.pass, fail: proof.green.fail }, { outcome: "passed", tests: 1, pass: 1, fail: 0 });
  assert.match(proof.red.line, /failed: 1 of 1 tests \(exit 1\)/);
  assert.match(proof.green.line, /passed: 1 of 1 tests \(exit 0\)/);
});

test("the two runs happen in the base and head exports under the proof folder, and the scratch folder is removed after", (t) => {
  const s = setUp(t);
  const ports = fakePorts([RED, GREEN]);
  proveWith(s, s.commit(FIX), ports);
  const [first, second] = ports.calls.map((call) => call.dir);
  const scratch = ports.removed[0];
  assert.equal(ports.removed.length, 1);
  assert.equal(relative(join(s.home, "contrib", "proof"), scratch).split(sep).length, 1);
  assert.deepEqual([first, second], [join(scratch, "base"), join(scratch, "head")]);
});

test("a test that passes on the base is refused and the fix goes to an issue only", (t) => {
  const s = setUp(t);
  const ports = fakePorts([GREEN]);
  const proof = proveWith(s, s.commit(FIX), ports);
  assert.deepEqual({ ok: proof.ok, verdict: proof.verdict }, { ok: false, verdict: "base-passes" });
  assert.equal(ports.calls.length, 1);
});

test("a test that still fails on the head is refused", (t) => {
  const s = setUp(t);
  const proof = proveWith(s, s.commit(FIX), fakePorts([RED, RED]));
  assert.deepEqual({ ok: proof.ok, verdict: proof.verdict }, { ok: false, verdict: "head-fails" });
});

test("a source change with no changed test is refused and a docs-only change needs none, and no run starts", (t) => {
  const s = setUp(t);
  const ports = fakePorts([]);
  const code = s.commit({ "src/answer.mjs": "export const answer = 2;\n" });
  assert.equal(proveWith(s, code, ports).verdict, "no-test");
  const docs = proveWith({ ...s, base: code }, s.commit({ "docs/guide.md": "hello\n" }), ports);
  assert.deepEqual({ ok: docs.ok, verdict: docs.verdict, tests: docs.tests }, { ok: true, verdict: "docs-only", tests: [] });
  assert.equal(proveWith(s, s.base, ports).verdict, "no-change");
  assert.deepEqual([ports.calls.length, ports.removed.length], [0, 0]);
});

test("the head's test-side files reach the base export, its source fix does not, and no other test file is exported", (t) => {
  const s = setUp(t);
  const head = s.commit({ ...FIX, "tests/fixtures/data.json": "{}\n", "tests/other.test.mjs": ANSWER_TEST(42) });
  const inspect = (dir) => ({ source: readFileSync(join(dir, "src/answer.mjs"), "utf8"), fixture: existsSync(join(dir, "tests/fixtures/data.json")) });
  const ports = fakePorts([RED, GREEN], inspect);
  const proof = proveWith(s, head, ports);
  assert.equal(proof.verdict, "proven");
  assert.equal(ports.calls[0].seen.source, "export const answer = 1;\n");
  assert.equal(ports.calls[0].seen.fixture, true);
  assert.equal(ports.calls[1].seen.source, "export const answer = 42;\n");
  for (const { files } of ports.calls) {
    assert.equal(files.includes("tests/old.test.mjs"), false);
    assert.equal(files.includes("tests/helper/data.json"), true);
    assert.equal(files.filter((file) => file.endsWith(".test.mjs")).length, 2);
  }
});

test("a run that crashes or finds no test is not a result", (t) => {
  const s = setUp(t);
  const head = s.commit(FIX);
  assert.equal(proveWith(s, head, fakePorts([{ ok: false, code: null, output: "spawn ETIMEDOUT" }])).verdict, "base-broken");
  assert.equal(proveWith(s, head, fakePorts([{ ok: true, code: 0, output: "# tests 0\n# pass 0\n# fail 0\n" }])).verdict, "base-broken");
  assert.equal(proveWith(s, head, fakePorts([RED, { ok: false, code: null, output: "" }])).verdict, "head-broken");
});

test("the scratch folder is removed even when a run throws", (t) => {
  const s = setUp(t);
  const ports = fakePorts([new Error("boom")]);
  assert.throws(() => proveWith(s, s.commit(FIX), ports), /boom/);
  assert.equal(ports.removed.length, 1);
});

test("with the real seams the proof runs the new test on both exports and leaves nothing behind", (t) => {
  const s = setUp(t);
  const head = s.commit(FIX);
  const before = { status: plainGit(s.root, "status", "--porcelain"), index: readFileSync(join(s.root, ".git", "index")), refs: plainGit(s.root, "for-each-ref") };
  const proof = proveReal(s, head);
  assert.equal(proof.verdict, "proven");
  assert.deepEqual({ tests: proof.red.tests, fail: proof.red.fail }, { tests: 1, fail: 1 });
  assert.deepEqual({ tests: proof.green.tests, pass: proof.green.pass }, { tests: 1, pass: 1 });
  assert.equal(plainGit(s.root, "status", "--porcelain"), before.status);
  assert.deepEqual(readFileSync(join(s.root, ".git", "index")), before.index);
  assert.equal(plainGit(s.root, "for-each-ref"), before.refs);
  assert.deepEqual(readdirSync(join(s.home, "contrib", "proof")), []);
});

test("with the real seams a test that passes on the base is refused and the exports are still removed", (t) => {
  const s = setUp(t);
  const head = s.commit({ ...FIX, "tests/answer.test.mjs": ANSWER_TEST(1) });
  assert.deepEqual({ ok: proveReal(s, head).ok, left: readdirSync(join(s.home, "contrib", "proof")) }, { ok: false, left: [] });
});

test("the diff size counts changed lines and files from the merge base", (t) => {
  const s = setUp(t);
  const head = s.commit({ "src/answer.mjs": "export const answer = 42;\nexport const more = 1;\n", "docs/a.md": "x\ny\n" });
  assert.deepEqual(diffSize({ git: s.git, cwd: s.root, base: s.base, head }), { lines: 5, files: 2 });
});
