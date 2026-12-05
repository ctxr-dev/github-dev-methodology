import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CHECK_STEPS, treeFingerprint } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/check-record.mjs";
import { previewSend } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/send.mjs";
import { REQUIRED_KEYS } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/text.mjs";
import { git as plainGit } from "../worktrees/lib/env.mjs";
import { PULL_TEXT, sendWorld } from "./helpers/send-world.mjs";

const send = (world, text) => previewSend({ deps: world.deps, key: "FIX-1", issueOnly: false, text });

function writeCheckRecord(world, worktree) {
  const treeId = treeFingerprint(world.deps.git, worktree, plainGit(worktree, "rev-parse", "HEAD"));
  const check = CHECK_STEPS.map((name) => ({ name, total: 10, failed: 0, skipped: 0 }));
  const evidence = join(world.home, "repos", "github.com", "ctxr-dev", "calmer", "evidence");
  mkdirSync(evidence, { recursive: true });
  writeFileSync(join(evidence, `${treeId}.json`), `${JSON.stringify({ v: 1, fingerprint: treeId, node: "22.22.3", check })}\n`);
  return treeId;
}

async function readyWorld(t, { withRecord = false } = {}) {
  const world = sendWorld(t);
  await world.start();
  const worktree = world.commitFix();
  const treeId = withRecord ? writeCheckRecord(world, worktree) : null;
  return { world, treeId };
}

test("E16: a count of tests that the record does not hold stops the preview, names it and stores nothing", async (t) => {
  const { world } = await readyWorld(t);
  const result = await send(world, { ...PULL_TEXT, changed: "The pattern now accepts both forms and all 120 tests pass." });
  assert.equal(result.exit, 1, result.lines.join("\n"));
  assert.match(result.lines.join("\n"), /\(120\)/);
  assert.match(result.lines.join("\n"), /record/);
  assert.equal(world.fake.stored.size, 0);
  assert.deepEqual(world.upstream.writes(), []);
  assert.equal(world.record().state, "started");
});

test("E16: the count is read in every free-text key of the pull request", async (t) => {
  const { world } = await readyWorld(t);
  for (const key of REQUIRED_KEYS.pull) {
    const result = await send(world, { ...PULL_TEXT, [key]: "all 77 tests pass" });
    assert.equal(result.exit, 1, `${key}: ${result.lines.join("\n")}`);
    assert.match(result.lines.join("\n"), /\(77\)/, key);
  }
  assert.equal(world.fake.stored.size, 0);
});

test("E16: a count that the proof lines hold and numbers that count nothing go through", async (t) => {
  const { world } = await readyWorld(t);
  const text = { ...PULL_TEXT, wrong: "gh 2.110.0 prints a line that held 41 before. 1 test fails before the change.", changed: "The pattern reads 42 now and 1 test passes after the change." };
  const result = await send(world, text);
  assert.equal(result.exit, 0, result.lines.join("\n"));
  const stored = world.fake.stored.get(result.data.previewId);
  assert.match(stored.body, /1 test fails before the change\./);
  assert.match(stored.body, /failed: 1 of 1 tests/);
  assert.match(stored.body, /passed: 1 of 1 tests/);
});

test("E16: a count that the check record holds goes through and another one beside it is refused", async (t) => {
  const { world } = await readyWorld(t, { withRecord: true });
  const held = await send(world, { ...PULL_TEXT, changed: "The 10 checks of the unit step pass." });
  assert.equal(held.exit, 0, held.lines.join("\n"));
  const stray = await send(world, { ...PULL_TEXT, changed: "The 10 checks of the unit step pass and 12 specs pass." });
  assert.equal(stray.exit, 1, stray.lines.join("\n"));
  assert.match(stray.lines.join("\n"), /\(12\)/);
});

test("E16: digits inside the tree id of the record do not make a count true", async (t) => {
  const { world, treeId } = await readyWorld(t, { withRecord: true });
  const counted = (digits) => digits.replace(/^0+(?=\d)/, "");
  const run = (treeId.match(/\d{2,}/g) ?? []).filter((digits) => !["0", "1", "10"].includes(counted(digits))).sort((a, b) => b.length - a.length)[0];
  assert.ok(run !== undefined, `the tree id ${treeId} has no digit run to test with`);
  const result = await send(world, { ...PULL_TEXT, changed: `All ${run} tests pass.` });
  assert.equal(result.exit, 1, result.lines.join("\n"));
  assert.match(result.lines.join("\n"), new RegExp(`\\(${counted(run)}\\)`));
});

test("E16: the issue text is not read for counts because the issue has no record", async (t) => {
  const world = sendWorld(t);
  const text = { summary: "the check fails", happened: "All 120 tests pass but the check fails.", expected: "It should read the version.", steps: "Run the check." };
  const result = await previewSend({ deps: world.deps, key: null, issueOnly: true, text });
  assert.equal(result.exit, 0, result.lines.join("\n"));
});
