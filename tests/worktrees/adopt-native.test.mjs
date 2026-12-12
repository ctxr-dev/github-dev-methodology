import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { adopt } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/adopt.mjs";
import { previewCleanup } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/cleanup.mjs";
import { git as sh, makeEnv, publish } from "./lib/env.mjs";

const NATIVE = [
  ["claude", (env) => join(env.repo, ".claude/worktrees/agent-1"), () => ({})],
  ["codex", (env) => join(env.base, "account/.codex/worktrees/ab12/widgets"), () => ({})],
  ["codex with CODEX_HOME", (env) => join(env.base, "codex-home/worktrees/cd34/widgets"), (env) => ({ env: { CODEX_HOME: join(env.base, "codex-home") } })],
  ["omp", (env) => join(env.base, "account/.omp/wt/widgets-1"), () => ({})],
];

const headOf = (env, key) => env.kit().chains.read(env.kit().chains.dirOf(env.kit().repository.identity, key));

function mergedWorktree(env, path, branch) {
  mkdirSync(dirname(path), { recursive: true });
  sh(env.repo, "worktree", "add", "-q", "-b", branch, path);
  writeFileSync(join(path, "work.txt"), "w\n");
  sh(path, "add", "-A");
  sh(path, "commit", "-q", "-m", `work ${branch}`);
  sh(env.repo, "merge", "--squash", branch);
  sh(env.repo, "commit", "-q", "-m", `squash ${branch}`);
  publish(env.repo);
}

for (const [client, pathOf, extraOf] of NATIVE) {
  test(`adopt refuses a ${client} worktree, writes no lease and cleanup keeps it`, async (t) => {
    const env = makeEnv(t);
    const path = pathOf(env);
    mergedWorktree(env, path, "worktree-ABC-9-native");
    const before = await previewCleanup(env.kit(undefined, extraOf(env)), { only: "worktrees" });
    assert.equal(before.data.candidates.length, 0, "control: a client worktree that was never adopted is not a candidate");
    const refused = await adopt(env.kit(undefined, extraOf(env)), { key: "ABC-9", confirm: true, path });
    assert.equal(refused.exit, 1, refused.lines.join("\n"));
    assert.match(refused.lines[0], /^a client-native worktree is never leased: (claude|codex|omp) made .+ itself and keeps it$/);
    assert.equal(headOf(env, "ABC-9").records.length, 0);
    assert.doesNotMatch(sh(env.repo, "worktree", "list", "--porcelain"), /locked/);
    const after = await previewCleanup(env.kit(undefined, extraOf(env)), { only: "worktrees" });
    assert.equal(after.data.candidates.length, 0, after.lines.join("\n"));
    assert.equal(existsSync(path), true);
  });
}

test("adopt finds a client worktree by the key in its branch name and refuses it as well", async (t) => {
  const env = makeEnv(t);
  mergedWorktree(env, join(env.repo, ".claude/worktrees/agent-2"), "worktree-ABC-10-native");
  const refused = await adopt(env.kit(), { key: "ABC-10", confirm: true });
  assert.equal(refused.exit, 1, refused.lines.join("\n"));
  assert.match(refused.lines[0], /a client-native worktree is never leased/);
  assert.equal(headOf(env, "ABC-10").records.length, 0);
  assert.equal((await previewCleanup(env.kit(), { only: "worktrees" })).data.candidates.length, 0);
});

test("control: the same merged worktree in a calmer folder is adopted and becomes a candidate", async (t) => {
  const env = makeEnv(t);
  const path = join(env.home, "worktrees/github.com/acme/widgets/worktree-ABC-11-plain");
  mergedWorktree(env, path, "worktree-ABC-11-plain");
  const done = await adopt(env.kit(), { key: "ABC-11", confirm: true, path });
  assert.equal(done.exit, 0, done.lines.join("\n"));
  const preview = await previewCleanup(env.kit(), { only: "worktrees" });
  assert.deepEqual(preview.data.candidates.map((row) => row.branch), ["worktree-ABC-11-plain"]);
});

test("adopt run from another worktree of the repository still refuses the Claude worktree of the main checkout", async (t) => {
  const env = makeEnv(t);
  const other = join(env.home, "worktrees/github.com/acme/widgets/worktree-ABC-12-other");
  mkdirSync(dirname(other), { recursive: true });
  sh(env.repo, "worktree", "add", "-q", "-b", "worktree-ABC-12-other", other);
  mergedWorktree(env, join(env.repo, ".claude/worktrees/agent-3"), "worktree-ABC-13-native");
  const refused = await adopt(env.kit(undefined, { cwd: other }), { key: "ABC-13", confirm: true });
  assert.equal(refused.exit, 1, refused.lines.join("\n"));
  assert.match(refused.lines[0], /^a client-native worktree is never leased: claude made .+ itself and keeps it$/);
  assert.equal(headOf(env, "ABC-13").records.length, 0);
});
