import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { applyCleanup, previewCleanup } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/cleanup.mjs";
import { release, work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, makeEnv, publish } from "./lib/env.mjs";

const DAY = 24 * 60 * 60 * 1000;

async function mergedTree(env, key, branch) {
  const result = await work(env.kit(), { key, branch });
  assert.equal(result.exit, 0, result.lines.join("\n"));
  const path = join(env.home, "worktrees/github.com/acme/widgets", branch);
  writeFileSync(join(path, `${branch}.txt`), "w\n");
  sh(path, "add", "-A");
  sh(path, "commit", "-q", "-m", `work ${key}`);
  sh(env.repo, "merge", "--squash", branch);
  sh(env.repo, "commit", "-q", "-m", `squash ${key}`);
  publish(env.repo);
  return path;
}

async function goneChain(env, key, branch) {
  assert.equal((await work(env.kit(), { key, branch })).exit, 0);
  assert.equal((await release(env.kit(), { key })).exit, 0);
  sh(env.repo, "worktree", "remove", join(env.home, "worktrees/github.com/acme/widgets", branch));
  sh(env.repo, "branch", "-D", branch);
  await previewCleanup(env.kit(), { only: "state" });
  env.clock.now += 31 * DAY;
}

test("D1043: apply skips a worktree that got an ignored file after the preview", async (t) => {
  const env = makeEnv(t);
  const path = await mergedTree(env, "ABC-1", "a1");
  const id = (await previewCleanup(env.kit(), { only: null })).data.previewId;
  writeFileSync(join(path, ".env"), "SECRET=unsaved\n");
  const done = await applyCleanup(env.kit(), { id });
  assert.equal(done.exit, 1, done.lines.join("\n"));
  assert.match(done.lines.join("\n"), /skipped .*a1: it changed after the preview/);
  assert.equal(readFileSync(join(path, ".env"), "utf8"), "SECRET=unsaved\n");
});

test("D1043: apply skips a worktree whose listed ignored file grew after the preview", async (t) => {
  const env = makeEnv(t);
  const path = await mergedTree(env, "ABC-2", "a2");
  writeFileSync(join(path, ".env"), "A=1\n");
  const preview = await previewCleanup(env.kit(), { only: null });
  assert.match(preview.lines.join("\n"), /ignored \.env 4 bytes/);
  writeFileSync(join(path, ".env"), "A=1\nB=2\nC=3\n");
  const done = await applyCleanup(env.kit(), { id: preview.data.previewId });
  assert.equal(done.exit, 1, done.lines.join("\n"));
  assert.match(done.lines.join("\n"), /skipped .*a2: it changed after the preview/);
  assert.equal(existsSync(join(path, ".env")), true);
});

test("D1043: apply removes a worktree whose ignored files did not change", async (t) => {
  const env = makeEnv(t);
  const path = await mergedTree(env, "ABC-3", "a3");
  writeFileSync(join(path, ".env"), "A=1\n");
  const id = (await previewCleanup(env.kit(), { only: null })).data.previewId;
  const done = await applyCleanup(env.kit(), { id });
  assert.equal(done.exit, 0, done.lines.join("\n"));
  assert.equal(existsSync(path), false);
});

test("D1043: apply keeps a lease chain that was taken again after the preview", async (t) => {
  const env = makeEnv(t);
  await goneChain(env, "ABC-4", "a4");
  const preview = await previewCleanup(env.kit(), { only: "state" });
  assert.equal(preview.data.chains.length, 1);
  const dir = preview.data.chains[0].dir;
  assert.equal((await work(env.kit(), { key: "ABC-4", branch: "a4" })).exit, 0);
  const before = readdirSync(dir);
  const done = await applyCleanup(env.kit(), { id: preview.data.previewId });
  assert.equal(done.exit, 1, done.lines.join("\n"));
  assert.match(done.lines.join("\n"), /skipped ABC-4: it changed after the preview/);
  assert.deepEqual(readdirSync(dir), before);
});

test("D1043: apply removes a lease chain that did not change after the preview", async (t) => {
  const env = makeEnv(t);
  await goneChain(env, "ABC-5", "a5");
  const preview = await previewCleanup(env.kit(), { only: "state" });
  const dir = preview.data.chains[0].dir;
  const done = await applyCleanup(env.kit(), { id: preview.data.previewId });
  assert.equal(done.exit, 0, done.lines.join("\n"));
  assert.match(done.lines.join("\n"), /removed ABC-5/);
  assert.equal(existsSync(dir) ? readdirSync(dir).length : 0, 0);
});
