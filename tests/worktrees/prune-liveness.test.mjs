import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checkRecord, newRecord } from "../../plugins/calmer/skills/calmer/scripts/core/leases/record.mjs";
import { applyCleanup, previewCleanup, pruneOne } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/cleanup.mjs";
import { processStart, stateRecord } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/kit.mjs";
import { repairKey } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/repair.mjs";
import { work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, GONE_PROCESS, makeEnv, publish } from "./lib/env.mjs";

const tree = (env, folder) => join(env.home, "worktrees/github.com/acme/widgets", folder);
const headOf = (env, key) => env.kit().chains.read(env.kit().chains.dirOf(env.kit().repository.identity, key));
const livePruner = (env) => ({ pid: process.pid, start: processStart(env.exec, process.pid) });

async function pruningHead(env, key, branch, creator) {
  await work(env.kit(), { key, branch });
  const kit = env.kit();
  const dir = kit.chains.dirOf(kit.repository.identity, key);
  const head = kit.chains.read(dir).head;
  await kit.chains.append(dir, { head, record: newRecord(stateRecord(kit, head, { state: "pruning", creator })) });
  sh(env.repo, "worktree", "unlock", tree(env, branch));
}

async function mergedCandidate(env, key, branch) {
  assert.equal((await work(env.kit(), { key, branch })).exit, 0);
  const path = tree(env, branch);
  writeFileSync(join(path, `${branch}.txt`), "w\n");
  sh(path, "add", "-A");
  sh(path, "commit", "-q", "-m", `work ${key}`);
  sh(env.repo, "merge", "--squash", branch);
  sh(env.repo, "commit", "-q", "-m", `squash ${key}`);
  publish(env.repo);
  return { path, preview: await previewCleanup(env.kit(), { only: "worktrees" }) };
}

test("repair leaves a pruning head alone while the process that is pruning it is alive", async (t) => {
  const env = makeEnv(t);
  await pruningHead(env, "ABC-20", "b20", livePruner(env));
  const result = await repairKey(env.kit(), "ABC-20");
  assert.deepEqual(result, { key: "ABC-20", actions: [], alerts: [], untracked: [] });
  assert.equal(headOf(env, "ABC-20").head.state, "pruning");
  assert.equal(headOf(env, "ABC-20").records.length, 3);
  assert.doesNotMatch(sh(env.repo, "worktree", "list", "--porcelain"), /locked calmer key=ABC-20/);
});

test("repair settles a pruning head whose pruner is gone or whose pid now belongs to another process", async (t) => {
  const env = makeEnv(t);
  const reused = { pid: process.pid, start: "Thu Jan  1 00:00:00 1970" };
  for (const [key, branch, creator] of [["ABC-21", "b21", GONE_PROCESS], ["ABC-22", "b22", reused]]) {
    await pruningHead(env, key, branch, creator);
    const result = await repairKey(env.kit(), key);
    assert.equal(result.actions.length, 1, key);
    assert.equal(headOf(env, key).head.state, "held", key);
    assert.match(sh(env.repo, "worktree", "list", "--porcelain"), new RegExp(`locked calmer key=${key}`));
  }
});

test("a prune writes its own pid and start time into the pruning record", async (t) => {
  const env = makeEnv(t);
  const { preview, path } = await mergedCandidate(env, "ABC-23", "b23");
  const seen = [];
  const kit = env.kit();
  const chains = { ...kit.chains, append: async (dir, args) => { seen.push(args.record); return kit.chains.append(dir, args); } };
  const done = await applyCleanup({ ...kit, chains }, { id: preview.data.previewId });
  assert.equal(done.exit, 0, done.lines.join("\n"));
  const pruning = seen.find((record) => record.state === "pruning");
  assert.equal(pruning.creator_pid, process.pid);
  assert.equal(pruning.creator_start, processStart(env.exec, process.pid));
  assert.deepEqual(checkRecord(pruning), []);
  assert.equal(existsSync(path), false);
});

test("a prune whose closing record loses the compare-and-swap is reported and not counted as removed", async (t) => {
  const env = makeEnv(t);
  const { preview, path } = await mergedCandidate(env, "ABC-24", "b24");
  const kit = env.kit();
  const chains = { ...kit.chains, append: async (dir, args) => (args.record.state === "released" ? { ok: false, stale: true } : kit.chains.append(dir, args)) };
  const done = await applyCleanup({ ...kit, chains }, { id: preview.data.previewId });
  assert.equal(done.exit, 1);
  assert.match(done.lines.join("\n"), /^failed .*b24: the lease chain of ABC-24 changed while the worktree was removed, so its released record was not written \(pin refs\/calmer\/pruned\/b24\//m);
  assert.match(done.lines.join("\n"), /1 not removed/);
  assert.equal(done.data.results[0].status, "failed");
  assert.equal(existsSync(path), false);
  assert.equal(headOf(env, "ABC-24").head.state, "pruning");
});

test("pruneOne closes the chain with a released record when nothing interferes", async (t) => {
  const env = makeEnv(t);
  const { preview } = await mergedCandidate(env, "ABC-25", "b25");
  const result = await pruneOne(env.kit(), preview.data.candidates[0]);
  assert.equal(result.status, "removed");
  assert.deepEqual(headOf(env, "ABC-25").records.map((record) => record.state), ["creating", "held", "pruning", "released"]);
});
