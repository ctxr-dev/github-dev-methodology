import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { adopt } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/adopt.mjs";
import { applyCleanup, previewCleanup } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/cleanup.mjs";
import { listPins } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/pin.mjs";
import { release, work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, makeEnv, publish } from "./lib/env.mjs";

const folderOf = (env, branch) => join(env.home, "worktrees/github.com/acme/widgets", branch);
const branchExists = (env, name) => sh(env.repo, "branch", "--list", name) !== "";
const headOf = (env, key) => {
  const kit = env.kit();
  return kit.chains.read(kit.chains.dirOf(kit.repository.identity, key)).head;
};

function commitIn(path, name) {
  writeFileSync(join(path, `${name}.txt`), "w\n");
  sh(path, "add", "-A");
  sh(path, "commit", "-q", "-m", `work ${name}`);
}

function squashIntoDefault(env, branch) {
  sh(env.repo, "merge", "--squash", branch);
  sh(env.repo, "commit", "-q", "-m", `squash ${branch}`);
  publish(env.repo);
}

async function releasedTree(env, key, branch, { merge = true } = {}) {
  const started = await work(env.kit(), { key, branch });
  assert.equal(started.exit, 0, started.lines.join("\n"));
  const path = folderOf(env, branch);
  commitIn(path, branch);
  if (merge) squashIntoDefault(env, branch);
  const done = await release(env.kit(), { key });
  assert.equal(done.exit, 0, done.lines.join("\n"));
  assert.match(done.lines.join("\n"), /and unlocked its worktree/);
  return path;
}

test("a released worktree that Calmer made is a candidate and apply removes it after the pin", async (t) => {
  const env = makeEnv(t);
  const path = await releasedTree(env, "ABC-1", "r1");
  const tip = sh(env.repo, "rev-parse", "r1");
  const preview = await previewCleanup(env.kit(), { only: null });
  assert.deepEqual(preview.data.candidates.map((row) => [row.branch, row.lease]), [["r1", "released@3"]]);
  const done = await applyCleanup(env.kit(), { id: preview.data.previewId });
  assert.equal(done.exit, 0, done.lines.join("\n"));
  assert.equal(existsSync(path), false);
  assert.equal(branchExists(env, "r1"), false);
  assert.deepEqual(listPins(env.kit().git, env.repo, "r1").map((pin) => pin.sha), [tip]);
  assert.equal(headOf(env, "ABC-1").state, "released");
});

test("a released worktree with an untracked file, with unmerged work or on another branch is kept", async (t) => {
  const env = makeEnv(t);
  const dirty = await releasedTree(env, "ABC-2", "d2");
  writeFileSync(join(dirty, "scratch.md"), "s\n");
  const unmerged = await releasedTree(env, "ABC-3", "u3", { merge: false });
  const moved = await releasedTree(env, "ABC-4", "m4");
  sh(moved, "switch", "-q", "-c", "elsewhere");
  const preview = await previewCleanup(env.kit(), { only: null });
  assert.deepEqual(preview.data.candidates, []);
  const text = preview.lines.join("\n");
  assert.match(text, /kept .*d2: dirty: 1 files/);
  assert.match(text, /kept .*u3: not merged/);
  assert.match(text, /kept .*m4: it does not carry the calmer lock reason/);
  for (const path of [dirty, unmerged, moved]) assert.equal(existsSync(path), true);
});

test("an unlocked worktree that is locked by another tool, has no lease, holds a lease or lies outside the Calmer folder is never a candidate", async (t) => {
  const env = makeEnv(t);
  const locked = await releasedTree(env, "ABC-5", "o5");
  sh(env.repo, "worktree", "lock", "--reason", "another tool", locked);
  assert.equal((await work(env.kit(), { key: "ABC-8", branch: "h8" })).exit, 0);
  const unlockedHeld = folderOf(env, "h8");
  commitIn(unlockedHeld, "h8");
  squashIntoDefault(env, "h8");
  sh(env.repo, "worktree", "unlock", unlockedHeld);
  const unleased = join(env.base, "unleased");
  sh(env.repo, "worktree", "add", "-q", "-b", "nolease", unleased);
  commitIn(unleased, "nolease");
  squashIntoDefault(env, "nolease");
  const outside = join(env.base, "outside");
  sh(env.repo, "worktree", "add", "-q", "-b", "fgn", outside);
  commitIn(outside, "fgn");
  squashIntoDefault(env, "fgn");
  assert.equal((await adopt(env.kit(), { key: "ABC-6", confirm: true, path: outside })).exit, 0);
  assert.equal((await release(env.kit(), { key: "ABC-6" })).exit, 0);
  const preview = await previewCleanup(env.kit(), { only: null });
  assert.deepEqual(preview.data.candidates, []);
  assert.equal(preview.lines.filter((line) => line.startsWith("  kept ")).length, 4);
  for (const path of [locked, unlockedHeld, unleased, outside]) assert.equal(existsSync(path), true);
});

test("a failed removal of a released worktree keeps the files and the released lease", async (t) => {
  const env = makeEnv(t);
  const path = await releasedTree(env, "ABC-7", "f7");
  const id = (await previewCleanup(env.kit(), { only: null })).data.previewId;
  const kit = env.kit();
  const git = { ...kit.git, run: (cwd, args, options) => (args[0] === "worktree" && args[1] === "remove" ? { status: 1, stdout: "", stderr: "boom\n" } : kit.git.run(cwd, args, options)) };
  const done = await applyCleanup({ ...kit, git }, { id });
  assert.equal(done.exit, 1);
  assert.match(done.lines.join("\n"), /removal failed: boom/);
  assert.equal(existsSync(path), true);
  assert.equal(branchExists(env, "f7"), true);
  assert.equal(headOf(env, "ABC-7").state, "released");
});
