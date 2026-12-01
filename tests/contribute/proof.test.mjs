import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { diffSize, proofEnv, runProof } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/proof.mjs";
import { createGit } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/git.mjs";
import { writeFiles } from "../seams/lib/tmp.mjs";
import { git as plainGit, makeEnv } from "../worktrees/lib/env.mjs";

const ANSWER_TEST = (expected) => `import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { answer } from "../src/answer.mjs";\n\ntest("the answer", () => {\n  assert.equal(answer, ${expected});\n});\n`;

function setUp(t) {
  const world = makeEnv(t);
  const root = world.repo;
  writeFiles(root, { "package.json": '{"type":"module"}\n', "src/answer.mjs": "export const answer = 1;\n" });
  plainGit(root, "add", "-A");
  plainGit(root, "commit", "-q", "-m", "base");
  const commit = (files, message = "change") => {
    writeFiles(root, files);
    plainGit(root, "add", "-A");
    plainGit(root, "commit", "-q", "-m", message);
    return plainGit(root, "rev-parse", "HEAD");
  };
  const scratch = join(world.base, "scratch");
  mkdirSync(scratch);
  return { ...world, root, base: plainGit(root, "rev-parse", "HEAD"), commit, scratch, git: createGit({ exec: world.exec }) };
}

const prove = (s, head, extra = {}) => runProof({ git: s.git, cwd: s.root, base: s.base, head, tempRoot: s.scratch, ...extra });

test("a fix with a test that fails on the base and passes on the head is proven with both lines recorded", (t) => {
  const s = setUp(t);
  const head = s.commit({ "src/answer.mjs": "export const answer = 42;\n", "tests/answer.test.mjs": ANSWER_TEST(42) });
  const proof = prove(s, head);
  assert.equal(proof.ok, true);
  assert.equal(proof.verdict, "proven");
  assert.deepEqual(proof.tests, ["tests/answer.test.mjs"]);
  assert.equal(proof.command, "node --test tests/answer.test.mjs");
  assert.equal(proof.red.outcome, "failed");
  assert.deepEqual({ tests: proof.red.tests, fail: proof.red.fail }, { tests: 1, fail: 1 });
  assert.equal(proof.green.outcome, "passed");
  assert.deepEqual({ tests: proof.green.tests, pass: proof.green.pass, fail: proof.green.fail }, { tests: 1, pass: 1, fail: 0 });
  assert.match(proof.red.line, /failed: 1 of 1 tests/);
  assert.match(proof.green.line, /passed: 1 of 1 tests/);
});

test("a test that passes on the base is refused and the fix goes to an issue only", (t) => {
  const s = setUp(t);
  const head = s.commit({ "src/answer.mjs": "export const answer = 42;\n", "tests/answer.test.mjs": ANSWER_TEST(1) });
  const proof = prove(s, head);
  assert.deepEqual({ ok: proof.ok, verdict: proof.verdict }, { ok: false, verdict: "base-passes" });
});

test("a test that still fails on the head is refused", (t) => {
  const s = setUp(t);
  const head = s.commit({ "tests/answer.test.mjs": ANSWER_TEST(42) });
  const proof = prove(s, head);
  assert.deepEqual({ ok: proof.ok, verdict: proof.verdict }, { ok: false, verdict: "head-fails" });
});

test("a source change with no changed test is refused and a docs-only change needs none", (t) => {
  const s = setUp(t);
  const code = s.commit({ "src/answer.mjs": "export const answer = 2;\n" });
  assert.equal(prove(s, code).verdict, "no-test");
  const docs = prove({ ...s, base: code }, s.commit({ "docs/guide.md": "hello\n" }), {});
  assert.deepEqual({ ok: docs.ok, verdict: docs.verdict, tests: docs.tests }, { ok: true, verdict: "docs-only", tests: [] });
});

test("the head's test-side files reach the base export but its source fix does not", (t) => {
  const s = setUp(t);
  const head = s.commit({ "src/answer.mjs": "export const answer = 42;\n", "tests/answer.test.mjs": ANSWER_TEST(42), "tests/fixtures/data.json": "{}\n" });
  const seen = [];
  const run = ({ dir, files }) => {
    seen.push({ source: readFileSync(join(dir, "src/answer.mjs"), "utf8"), fixture: existsSync(join(dir, "tests/fixtures/data.json")), files });
    return { status: seen.length === 1 ? 1 : 0, output: seen.length === 1 ? "# tests 1\n# pass 0\n# fail 1\n" : "# tests 1\n# pass 1\n# fail 0\n" };
  };
  const proof = prove(s, head, { run });
  assert.equal(proof.verdict, "proven");
  assert.equal(seen[0].source, "export const answer = 1;\n");
  assert.equal(seen[0].fixture, true);
  assert.equal(seen[1].source, "export const answer = 42;\n");
  assert.deepEqual(seen[0].files, ["tests/answer.test.mjs"]);
});

test("a run that crashes or finds no test is not a result", (t) => {
  const s = setUp(t);
  const head = s.commit({ "src/answer.mjs": "export const answer = 42;\n", "tests/answer.test.mjs": ANSWER_TEST(42) });
  assert.equal(prove(s, head, { run: () => ({ status: null, output: "" }) }).verdict, "base-broken");
  const silent = () => ({ status: 0, output: "# tests 0\n# pass 0\n# fail 0\n" });
  assert.equal(prove(s, head, { run: silent }).verdict, "base-broken");
});

test("the proof leaves the clone's working tree, index and refs as they were and removes its exports", (t) => {
  const s = setUp(t);
  const head = s.commit({ "src/answer.mjs": "export const answer = 42;\n", "tests/answer.test.mjs": ANSWER_TEST(42) });
  const before = { status: plainGit(s.root, "status", "--porcelain"), index: readFileSync(join(s.root, ".git", "index")), refs: plainGit(s.root, "for-each-ref") };
  prove(s, head);
  assert.equal(plainGit(s.root, "status", "--porcelain"), before.status);
  assert.deepEqual(readFileSync(join(s.root, ".git", "index")), before.index);
  assert.equal(plainGit(s.root, "for-each-ref"), before.refs);
  assert.deepEqual(readdirSync(s.scratch), []);
});

test("the test run gets a clean environment with no token and no Calmer switch", () => {
  const env = proofEnv({ PATH: "/usr/bin", LANG: "en_US.UTF-8", GH_TOKEN: "x", GITHUB_TOKEN: "y", CALMER_SECRETS: "off", CALMER_GUARD: "off", HOME: "/Users/me", NODE_TEST_CONTEXT: "child-v8", NODE_OPTIONS: "--require x" }, "/tmp/proof-home");
  assert.deepEqual(env, { PATH: "/usr/bin", LANG: "en_US.UTF-8", HOME: "/tmp/proof-home" });
});

test("the diff size counts changed lines and files from the merge base", (t) => {
  const s = setUp(t);
  const head = s.commit({ "src/answer.mjs": "export const answer = 42;\nexport const more = 1;\n", "docs/a.md": "x\ny\n" });
  assert.deepEqual(diffSize({ git: s.git, cwd: s.root, base: s.base, head }), { lines: 5, files: 2 });
});
