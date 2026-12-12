import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { newRecord } from "../../plugins/calmer/skills/calmer/scripts/core/leases/record.mjs";
import { stateRecord } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/kit.mjs";
import { repairKey } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/repair.mjs";
import { release, work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, GONE_PROCESS, makeEnv, SESSION_A, SESSION_B } from "./lib/env.mjs";

const SESSION_C = Object.freeze({ client: "codex", id: "sess-C", agentKind: "main", parentId: null });
const tree = (env, folder) => join(env.home, "worktrees/github.com/acme/widgets", folder);
const chainOf = (env, key) => env.kit().chains.read(env.kit().chains.dirOf(env.kit().repository.identity, key));
const holders = (env, key) => chainOf(env, key).records.map((record) => `${record.state}:${record.client}/${record.session_id}`);

async function prunedByAnother(env, key, branch) {
  assert.equal((await work(env.kit(SESSION_A), { key, branch })).exit, 0);
  const pruner = env.kit(SESSION_B);
  const dir = pruner.chains.dirOf(pruner.repository.identity, key);
  const head = pruner.chains.read(dir).head;
  const written = await pruner.chains.append(dir, { head, record: newRecord(stateRecord(pruner, head, { state: "pruning", creator: GONE_PROCESS })) });
  assert.ok(written.ok);
  sh(env.repo, "worktree", "unlock", tree(env, branch));
}

test("repair of a dead pruner's head gives the lease back to the session that held it", async (t) => {
  const env = makeEnv(t);
  await prunedByAnother(env, "ABC-30", "b30");
  const result = await repairKey(env.kit(SESSION_C), "ABC-30");
  assert.equal(result.actions.length, 1);
  assert.deepEqual(holders(env, "ABC-30").slice(-2), ["pruning:omp/sess-B", "held:claude/sess-A"]);
  const released = await release(env.kit(SESSION_A), { key: "ABC-30" });
  assert.equal(released.exit, 0, released.lines.join("\n"));
});

test("repair of a dead pruner's head does not take a lease from its holder for the repairing session", async (t) => {
  const env = makeEnv(t);
  await prunedByAnother(env, "ABC-31", "b31");
  await repairKey(env.kit(SESSION_C), "ABC-31");
  const refused = await release(env.kit(SESSION_C), { key: "ABC-31" });
  assert.notEqual(refused.exit, 0);
  assert.equal(chainOf(env, "ABC-31").head.session_id, "sess-A");
});

test("repair of a dead pruner's head over a released lease keeps the previous holder on the released record", async (t) => {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(SESSION_A), { key: "ABC-32", branch: "b32" })).exit, 0);
  assert.equal((await release(env.kit(SESSION_A), { key: "ABC-32" })).exit, 0);
  const pruner = env.kit(SESSION_B);
  const dir = pruner.chains.dirOf(pruner.repository.identity, "ABC-32");
  const head = pruner.chains.read(dir).head;
  await pruner.chains.append(dir, { head, record: newRecord(stateRecord(pruner, head, { state: "pruning", creator: GONE_PROCESS })) });
  await repairKey(env.kit(SESSION_C), "ABC-32");
  assert.deepEqual(holders(env, "ABC-32").slice(-2), ["pruning:omp/sess-B", "released:claude/sess-A"]);
});
