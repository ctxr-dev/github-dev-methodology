import assert from "node:assert/strict";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { applyCleanup, previewCleanup } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/cleanup.mjs";
import { listPins } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/pin.mjs";
import { release, work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, makeEnv, publish } from "./lib/env.mjs";

const DAY = 24 * 3600 * 1000;
const tree = (env, folder) => join(env.home, "worktrees/github.com/acme/widgets", folder);
const chainDir = (env, key) => join(env.home, "leases/github.com/acme/widgets", key);
const files = (env, key) => readdirSync(chainDir(env, key)).sort();
const preview = (env, only) => previewCleanup(env.kit(), { only });

async function prunedSquashMerge(t, key = "ABC-1", branch = "a1") {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key, branch })).exit, 0);
  writeFileSync(join(tree(env, branch), `${branch}.txt`), "w\n");
  sh(tree(env, branch), "add", "-A");
  sh(tree(env, branch), "commit", "-q", "-m", "w");
  sh(env.repo, "merge", "--squash", branch);
  sh(env.repo, "commit", "-q", "-m", "sq");
  publish(env.repo);
  const pruned = await applyCleanup(env.kit(), { id: (await preview(env, null)).data.previewId });
  assert.equal(pruned.exit, 0, pruned.lines.join("\n"));
  return env;
}

async function stateCleanup(env) {
  await preview(env, "state");
  env.clock.now += 31 * DAY;
  const due = await preview(env, "state");
  const done = await applyCleanup(env.kit(), { id: due.data.previewId });
  assert.equal(done.exit, 0, done.lines.join("\n"));
  return due;
}

test("D1045: state cleanup keeps the last record of a chain whose branch was pruned with a pin", async (t) => {
  const env = await prunedSquashMerge(t);
  assert.deepEqual(files(env, "ABC-1"), ["1.json", "2.json", "3.json", "4.json"]);
  const due = await stateCleanup(env);
  assert.deepEqual(due.data.chains.map((row) => row.epochs), [[1, 2, 3]]);
  assert.deepEqual(files(env, "ABC-1"), ["4.json"]);
});

test("D1045: a squash-merged key is not started again after state cleanup", async (t) => {
  const env = await prunedSquashMerge(t);
  await stateCleanup(env);
  const again = await work(env.kit(), { key: "ABC-1", branch: "a1" });
  assert.equal(again.exit, 1);
  assert.equal(again.lines[0], "ABC-1 was already merged on a1 and is never resurrected: ask for ABC-1-2");
  assert.equal(listPins(env.kit().git, env.repo, "a1").length, 1);
});

test("D1045: a chain that keeps only its last record is not a candidate again", async (t) => {
  const env = await prunedSquashMerge(t);
  await stateCleanup(env);
  env.clock.now += 90 * DAY;
  assert.deepEqual((await preview(env, "state")).data.chains, []);
  assert.deepEqual(files(env, "ABC-1"), ["4.json"]);
});

test("D1045: a new key may use the branch name of a pruned key after state cleanup", async (t) => {
  const env = await prunedSquashMerge(t);
  await stateCleanup(env);
  const second = await work(env.kit(), { key: "ABC-2", branch: "a1" });
  assert.equal(second.exit, 0, second.lines.join("\n"));
});

test("D1045: a released chain without a pin is removed whole", async (t) => {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: "ABC-3", branch: "a3" })).exit, 0);
  assert.equal((await release(env.kit(), { key: "ABC-3" })).exit, 0);
  sh(env.repo, "worktree", "remove", tree(env, "a3"));
  sh(env.repo, "branch", "-D", "a3");
  await preview(env, "state");
  env.clock.now += 31 * DAY;
  const due = await preview(env, "state");
  assert.deepEqual(due.data.chains.map((row) => row.epochs), [[1, 2, 3]]);
  assert.equal((await applyCleanup(env.kit(), { id: due.data.previewId })).exit, 0);
  assert.deepEqual(files(env, "ABC-3"), []);
  assert.equal((await work(env.kit(), { key: "ABC-3", branch: "a3" })).exit, 0);
});
