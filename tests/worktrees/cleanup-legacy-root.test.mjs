import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { adopt } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/adopt.mjs";
import { previewCleanup } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/cleanup.mjs";
import { listAll } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/list.mjs";
import { release, work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, makeEnv, publish } from "./lib/env.mjs";

const recordRoot = (env) => writeFileSync(join(env.home, "config.json"), JSON.stringify({ v: 2, scope: "global", set: { "worktrees.root": join(env.base, "Calmer/worktrees") } }));

test("D1046: a released worktree in the legacy folder stays a cleanup candidate after a root is recorded", async (t) => {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: "ABC-1", branch: "a1" })).exit, 0);
  const path = join(env.home, "worktrees/github.com/acme/widgets/a1");
  writeFileSync(join(path, "a1.txt"), "w\n");
  sh(path, "add", "-A");
  sh(path, "commit", "-q", "-m", "w");
  sh(env.repo, "merge", "--squash", "a1");
  sh(env.repo, "commit", "-q", "-m", "sq");
  publish(env.repo);
  assert.equal((await release(env.kit(), { key: "ABC-1" })).exit, 0);
  recordRoot(env);
  const preview = await previewCleanup(env.kit(), { only: "worktrees" });
  assert.deepEqual(preview.data.candidates.map((row) => row.branch), ["a1"]);
});

test("D1046: a worktree outside every Calmer folder is still kept after a root is recorded", async (t) => {
  const env = makeEnv(t);
  const outside = join(env.base, "outside");
  sh(env.repo, "worktree", "add", "-q", "-b", "fgn", outside);
  writeFileSync(join(outside, "fgn.txt"), "w\n");
  sh(outside, "add", "-A");
  sh(outside, "commit", "-q", "-m", "fgn");
  sh(env.repo, "merge", "--squash", "fgn");
  sh(env.repo, "commit", "-q", "-m", "sq");
  publish(env.repo);
  assert.equal((await adopt(env.kit(), { key: "ABC-2", confirm: true, path: outside })).exit, 0);
  assert.equal((await release(env.kit(), { key: "ABC-2" })).exit, 0);
  recordRoot(env);
  const preview = await previewCleanup(env.kit(), { only: "worktrees" });
  assert.deepEqual(preview.data.candidates, []);
});

test("D1046: list shows an unleased worktree of the legacy folder as untracked after a root is recorded", async (t) => {
  const env = makeEnv(t);
  recordRoot(env);
  const plain = join(env.home, "worktrees/github.com/acme/widgets/plain");
  sh(env.repo, "worktree", "add", "-q", "-b", "plain", plain);
  const table = await listAll(env.kit());
  assert.deepEqual(table.untracked.map((row) => row.branch), ["plain"]);
});
