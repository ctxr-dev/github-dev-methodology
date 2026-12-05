import assert from "node:assert/strict";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { applyCleanup, previewCleanup } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/cleanup.mjs";
import { release, work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, makeEnv, publish } from "./lib/env.mjs";

const OWN = { "naming.branch": { mode: "own" }, "worktrees.copy_list": [] };
const ownKit = (env) => env.kit(undefined, { config: (key) => OWN[key] });
const layout = (env) => join(env.home, "worktrees/github.com/acme/widgets");
const chainOf = (env, key) => {
  const kit = env.kit();
  return kit.chains.read(kit.chains.dirOf(kit.repository.identity, key));
};

async function squashAndPrune(env, key, path, branch) {
  writeFileSync(join(path, `${key}.txt`), "w\n");
  sh(path, "add", "-A");
  sh(path, "commit", "-q", "-m", `work ${key}`);
  sh(env.repo, "merge", "--squash", branch);
  sh(env.repo, "commit", "-q", "-m", `squash ${key}`);
  publish(env.repo);
  const preview = await previewCleanup(env.kit(), { only: null });
  const done = await applyCleanup(env.kit(), { id: preview.data.previewId });
  assert.equal(done.exit, 0, done.lines.join("\n"));
  assert.equal(sh(env.repo, "branch", "--list", branch), "");
  assert.equal(chainOf(env, key).head.state, "released");
  assert.equal(existsSync(path), false);
}

test("a key that is still held refuses a second branch and names the first", async (t) => {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: "ABC-3", branch: "feat/one" })).exit, 0);
  const second = await work(env.kit(), { key: "ABC-3", branch: "feat/two" });
  assert.equal(second.exit, 1);
  assert.match(second.lines[0], /already has the branch feat\/one/);
  assert.deepEqual(chainOf(env, "ABC-3").records.map((record) => record.state), ["creating", "held"]);
  assert.deepEqual(readdirSync(layout(env)), ["feat-one"]);
});

test("a key that is still held reuses its own branch when the same branch is asked for", async (t) => {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: "ABC-3", branch: "feat/one" })).exit, 0);
  const again = await work(env.kit(), { key: "ABC-3", branch: "feat/one" });
  assert.equal(again.exit, 0);
  assert.equal(again.data.reused, true);
  assert.equal(chainOf(env, "ABC-3").records.length, 2);
});

test("a squash-merged key stays refused after cleanup removed its branch, and the -2 key is free", async (t) => {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: "ABC-7", branch: "feat/seven" })).exit, 0);
  await squashAndPrune(env, "ABC-7", join(layout(env), "feat-seven"), "feat/seven");
  const records = chainOf(env, "ABC-7").records.length;
  for (const asked of [{ key: "ABC-7" }, { key: "ABC-7", branch: "feat/seven" }]) {
    const again = await work(env.kit(), asked);
    assert.equal(again.exit, 1, again.lines.join("\n"));
    assert.match(again.lines[0], /^ABC-7 was already merged on feat\/seven and is never resurrected: ask for ABC-7-2$/);
  }
  assert.equal(chainOf(env, "ABC-7").records.length, records);
  assert.equal(existsSync(join(layout(env), "feat-seven")), false);
  assert.equal((await work(env.kit(), { key: "ABC-7-2", branch: "feat/seven-2" })).exit, 0);
});

test("an own-rules key whose branch was merged and pruned is refused too", async (t) => {
  const env = makeEnv(t);
  assert.equal((await work(ownKit(env), { key: "ABC-12" })).exit, 0);
  const path = join(layout(env), "ABC-12");
  sh(path, "switch", "-q", "-c", "agent-twelve");
  await squashAndPrune(env, "ABC-12", path, "agent-twelve");
  const again = await work(ownKit(env), { key: "ABC-12" });
  assert.equal(again.exit, 1, again.lines.join("\n"));
  assert.match(again.lines[0], /^ABC-12 was already merged on agent-twelve and is never resurrected: ask for ABC-12-2$/);
  assert.equal(existsSync(path), false);
});

test("a released key whose branch was deleted without a prune can be worked on again", async (t) => {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: "ABC-8", branch: "feat/eight" })).exit, 0);
  const path = join(layout(env), "feat-eight");
  assert.equal((await release(env.kit(), { key: "ABC-8" })).exit, 0);
  sh(env.repo, "worktree", "remove", path);
  sh(env.repo, "branch", "-D", "feat/eight");
  const again = await work(env.kit(), { key: "ABC-8" });
  assert.equal(again.exit, 0, again.lines.join("\n"));
  assert.equal(chainOf(env, "ABC-8").head.state, "held");
});
