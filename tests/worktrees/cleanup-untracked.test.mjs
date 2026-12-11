import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { applyCleanup, previewCleanup, pruneOne, worktreeCandidates } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/cleanup.mjs";
import { work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, makeEnv, publish } from "./lib/env.mjs";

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

const hideUntracked = (env) => sh(env.repo, "config", "status.showUntrackedFiles", "no");

test("a merged worktree with an untracked file is kept as dirty when the user hides untracked files", async (t) => {
  const env = makeEnv(t);
  const path = await mergedTree(env, "ABC-1", "a1");
  hideUntracked(env);
  writeFileSync(join(path, "notes-unsaved.md"), "keep me\n");
  const preview = await previewCleanup(env.kit(), { only: null });
  assert.deepEqual(preview.data.candidates, []);
  assert.match(preview.lines.join("\n"), /kept .*a1: dirty: 1 files/);
  assert.equal(readFileSync(join(path, "notes-unsaved.md"), "utf8"), "keep me\n");
});

test("apply skips a worktree that got an untracked file after the preview when the user hides untracked files", async (t) => {
  const env = makeEnv(t);
  const path = await mergedTree(env, "ABC-2", "a2");
  hideUntracked(env);
  const id = (await previewCleanup(env.kit(), { only: null })).data.previewId;
  writeFileSync(join(path, "late-notes.md"), "late\n");
  const done = await applyCleanup(env.kit(), { id });
  assert.equal(done.exit, 1, done.lines.join("\n"));
  assert.match(done.lines.join("\n"), /skipped .*a2: it changed after the preview/);
  assert.equal(readFileSync(join(path, "late-notes.md"), "utf8"), "late\n");
});

test("the removal itself refuses a worktree with an untracked file when the user hides untracked files", async (t) => {
  const env = makeEnv(t);
  const path = await mergedTree(env, "ABC-3", "a3");
  const { candidates } = await worktreeCandidates(env.kit());
  assert.equal(candidates.length, 1);
  hideUntracked(env);
  writeFileSync(join(path, "raced.md"), "raced\n");
  const result = await pruneOne(env.kit(), candidates[0]);
  assert.equal(result.status, "failed");
  assert.match(result.reason, /^removal failed/);
  assert.equal(readFileSync(join(path, "raced.md"), "utf8"), "raced\n");
  assert.match(sh(env.repo, "worktree", "list", "--porcelain"), /locked calmer key=ABC-3/);
});

test("the preview lists the ignored folders that the removal deletes when the user hides untracked files", async (t) => {
  const env = makeEnv(t);
  const path = await mergedTree(env, "ABC-4", "a4");
  hideUntracked(env);
  mkdirSync(join(path, "node_modules"));
  writeFileSync(join(path, "node_modules/x.js"), "12345");
  const preview = await previewCleanup(env.kit(), { only: null });
  assert.equal(preview.data.candidates.length, 1);
  assert.match(preview.lines.join("\n"), /ignored node_modules \d+ bytes/);
});
