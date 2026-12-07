import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CHECK_STEPS, treeFingerprint } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/check-record.mjs";
import { proofFile } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { previewSend } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/send.mjs";
import { git as plainGit } from "../worktrees/lib/env.mjs";
import { ANSWER_TEST, ISSUE_TEXT, PULL_TEXT, sendWorld } from "./helpers/send-world.mjs";
import { switchesOn } from "./lib/checks-world.mjs";

const preview = (world, extra = {}) => previewSend({ deps: world.deps, key: "FIX-1", issueOnly: false, text: PULL_TEXT, ...extra });

test("a fix preview proves red and green, stores one preview and makes no public write", async (t) => {
  const world = sendWorld(t);
  await world.start();
  const worktree = world.commitFix();
  const result = await preview(world);
  assert.equal(result.exit, 0, result.lines.join("\n"));
  assert.match(result.lines.join("\n"), /preview-id: [0-9a-f]{16}/);
  assert.match(result.lines.join("\n"), new RegExp(`calmer contribute send --apply ${result.data.previewId}`));
  assert.deepEqual(world.upstream.writes(), []);
  const proof = JSON.parse(readFileSync(proofFile(world.home, "FIX-1"), "utf8"));
  assert.deepEqual({ verdict: proof.verdict, ok: proof.ok, tests: proof.tests }, { verdict: "proven", ok: true, tests: ["tests/answer.test.mjs"] });
  const stored = world.fake.stored.get(result.data.previewId);
  assert.equal(stored.mode, "pull");
  assert.equal(stored.branch, "fix/fix-1");
  assert.equal(stored.headSha, plainGit(worktree, "rev-parse", "HEAD"));
  assert.equal(stored.baseTip, world.tip);
  assert.equal(stored.forkExists, false);
  assert.deepEqual(stored.commits.map((commit) => commit.subject), ["fix(gh): accept the new version line"]);
  assert.deepEqual(stored.paths.sort(), ["src/answer.mjs", "tests/answer.test.mjs"]);
  assert.equal(world.record().state, "previewed");
});

test("the title is put through the send check while a switch file says the secret check is off", async (t) => {
  const world = sendWorld(t);
  const checked = [];
  world.deps.assertSendable = async (text) => {
    checked.push(text);
  };
  switchesOn(world.home);
  await world.start();
  world.commitFix();
  const result = await preview(world);
  assert.equal(result.exit, 0, result.lines.join("\n"));
  const stored = world.fake.stored.get(result.data.previewId);
  assert.ok(checked.includes(stored.title), `the title was not put through the send check: ${JSON.stringify(checked)}`);
});

test("with no check record the pull request is a draft with a Not run here line and the tree id", async (t) => {
  const world = sendWorld(t);
  await world.start();
  world.commitFix();
  const result = await preview(world);
  const stored = world.fake.stored.get(result.data.previewId);
  assert.equal(stored.draft, true);
  assert.match(stored.body, /## Not run here/);
  assert.match(stored.body, /check: no record covers this tree/);
  assert.match(stored.body, /tree id: [0-9a-f]{64}/);
  assert.match(stored.body, /Written with AI assistance\./);
  assert.match(stored.body, /failed: 1 of 1 tests/);
  assert.match(stored.body, /passed: 1 of 1 tests/);
});

test("E10: a green check record whose live step is unavailable gives a non-draft that names the step and its reason and shows no count for it", async (t) => {
  const world = sendWorld(t);
  await world.start();
  const worktree = world.commitFix();
  const treeId = treeFingerprint(world.deps.git, worktree, plainGit(worktree, "rev-parse", "HEAD"));
  const check = CHECK_STEPS.map((name) => (name === "e2e:live" ? { name, notRun: "unavailable: no token" } : { name, total: 10, failed: 0, skipped: 0 }));
  const evidence = join(world.home, "repos", "github.com", "ctxr-dev", "calmer", "evidence");
  mkdirSync(evidence, { recursive: true });
  writeFileSync(join(evidence, `${treeId}.json`), `${JSON.stringify({ v: 1, fingerprint: treeId, node: "22.22.3", check })}\n`);
  const result = await preview(world);
  assert.equal(result.exit, 0, result.lines.join("\n"));
  const stored = world.fake.stored.get(result.data.previewId);
  assert.equal(stored.draft, false);
  assert.match(stored.body, /^- e2e:live: unavailable: no token$/m);
  assert.match(stored.body, /^e2e:live: not run \(unavailable: no token\)$/m);
  assert.doesNotMatch(stored.body, /^e2e:live: \d+ run/m);
  assert.match(stored.body, /^unit: 10 run, 0 failed, 0 skipped$/m);
});

test("a test that passes on the base is refused, the work becomes an issue only and nothing is stored", async (t) => {
  const world = sendWorld(t);
  await world.start();
  world.commitFix("FIX-1", { "src/answer.mjs": "export const answer = 2;\n", "tests/answer.test.mjs": ANSWER_TEST(1) });
  const result = await preview(world);
  assert.equal(result.exit, 3);
  assert.match(result.lines.join("\n"), /passes on the base/);
  assert.match(result.lines.join("\n"), /--issue-only/);
  assert.equal(world.fake.stored.size, 0);
  assert.equal(JSON.parse(readFileSync(proofFile(world.home, "FIX-1"), "utf8")).verdict, "base-passes");
});

test("a source change with no test is refused", async (t) => {
  const world = sendWorld(t);
  await world.start();
  world.commitFix("FIX-1", { "src/answer.mjs": "export const answer = 2;\n" });
  const result = await preview(world);
  assert.equal(result.exit, 3);
  assert.match(result.lines.join("\n"), /no test/);
  assert.equal(world.fake.stored.size, 0);
});

test("a fix of more than 400 changed lines becomes an issue only and nothing is stored", async (t) => {
  const world = sendWorld(t);
  await world.start();
  world.commitFix("FIX-1", { "src/answer.mjs": "export const answer = 42;\n", "tests/answer.test.mjs": ANSWER_TEST(42), "docs/big.md": `${"line\n".repeat(450)}` });
  const result = await preview(world);
  assert.equal(result.exit, 3);
  assert.match(result.lines.join("\n"), /too big|400 lines/);
  assert.equal(world.fake.stored.size, 0);
});

test("a missing text key is named and nothing runs", async (t) => {
  const world = sendWorld(t);
  await world.start();
  world.commitFix();
  const { wrong, ...rest } = PULL_TEXT;
  const result = await preview(world, { text: rest });
  assert.equal(result.exit, 1);
  assert.match(result.lines.join("\n"), /wrong/);
  assert.equal(existsSync(proofFile(world.home, "FIX-1")), false);
});

test("a fork name that is taken stops the preview before the proof", async (t) => {
  const world = sendWorld(t, { upstream: { viewer: { fork: { state: "refused", repo: "alice/calmer", reason: "name_taken" } } } });
  await world.start();
  world.commitFix();
  const result = await preview(world);
  assert.equal(result.exit, 1);
  assert.match(result.lines.join("\n"), /alice\/calmer/);
  assert.equal(existsSync(proofFile(world.home, "FIX-1")), false);
  assert.equal(world.fake.stored.size, 0);
});

test("a hit of the private check stops the preview and stores nothing", async (t) => {
  const world = sendWorld(t, { blocked: "calmer: the diff holds a home-path in the diff" });
  await world.start();
  world.commitFix();
  const result = await preview(world);
  assert.equal(result.exit, 1);
  assert.deepEqual(result.lines.slice(-1), ["calmer: the diff holds a home-path in the diff"]);
  assert.equal(world.fake.stored.size, 0);
});

test("a send without a started contribution says to run start first", async (t) => {
  const world = sendWorld(t);
  const result = await preview(world);
  assert.equal(result.exit, 1);
  assert.match(result.lines.join("\n"), /calmer contribute start/);
});

test("without a key the only started contribution is used and two started ones need a key", async (t) => {
  const world = sendWorld(t);
  await world.start("FIX-1");
  world.commitFix("FIX-1");
  assert.equal((await preview(world, { key: null })).exit, 0);
  await world.start("FIX-2");
  const ambiguous = await preview(world, { key: null });
  assert.equal(ambiguous.exit, 1);
  assert.match(ambiguous.lines.join("\n"), /FIX-1, FIX-2/);
});

test("an issue preview needs no clone, no record and no fork and makes no write", async (t) => {
  const world = sendWorld(t);
  const result = await previewSend({ deps: world.deps, key: null, issueOnly: true, text: ISSUE_TEXT });
  assert.equal(result.exit, 0, result.lines.join("\n"));
  const stored = world.fake.stored.get(result.data.previewId);
  assert.equal(stored.mode, "issue");
  assert.equal(stored.title, ISSUE_TEXT.summary);
  assert.match(stored.body, /## How to repeat it/);
  assert.match(stored.body, /Written with AI assistance\./);
  assert.deepEqual([stored.branch, stored.headSha, stored.commits], [null, null, []]);
  assert.deepEqual(world.upstream.writes(), []);
  for (const name of ["clones", "worktrees", "contrib"]) assert.equal(existsSync(join(world.home, name)), false, name);
});

test("an issue text that holds a home path in the output is cleaned before it is shown", async (t) => {
  const world = sendWorld(t);
  const result = await previewSend({ deps: world.deps, key: null, issueOnly: true, text: { ...ISSUE_TEXT, output: "failed in /Users/pat/private-app/src/x.mjs for patricia" } });
  const stored = world.fake.stored.get(result.data.previewId);
  for (const leaked of ["/Users/pat", "private-app", "patricia"]) assert.equal(stored.body.includes(leaked), false, leaked);
});

test("issues closed to outsiders stop an issue preview", async (t) => {
  const world = sendWorld(t, { upstream: { policy: { issues: "closed" } } });
  const result = await previewSend({ deps: world.deps, key: null, issueOnly: true, text: ISSUE_TEXT });
  assert.equal(result.exit, 3);
  assert.equal(world.fake.stored.size, 0);
});

test("a preview with no fork asks the approved fork question, then the approved send question with the real file count", async (t) => {
  const world = sendWorld(t);
  await world.start();
  world.commitFix();
  const made = await previewSend({ deps: world.deps, key: "FIX-1", issueOnly: false, text: PULL_TEXT });
  const { texts } = world.deps.copy;
  assert.ok(made.lines.includes(`ask the user: ${texts["CT-OWN-COPY"].replace("{login}", "alice")}`));
  const send = made.lines.find((line) => line.startsWith("ask the user: This is exactly what will be posted under your name: "));
  assert.ok(send.endsWith("(2 files). 1 Send 2 Edit first 3 Cancel"), send);
  assert.ok(made.lines.indexOf(send) > made.lines.findIndex((line) => line.includes("a fork")));
});
