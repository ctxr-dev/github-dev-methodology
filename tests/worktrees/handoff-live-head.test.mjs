import assert from "node:assert/strict";
import { test } from "node:test";
import { STALE_EXIT, staleMessage } from "../../plugins/calmer/skills/calmer/scripts/core/leases/chain.mjs";
import { newRecord } from "../../plugins/calmer/skills/calmer/scripts/core/leases/record.mjs";
import { processStart, stateRecord } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/kit.mjs";
import { work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { dispatch } from "./lib/dispatch.mjs";
import { SESSION_A, SESSION_B, makeEnv } from "./lib/env.mjs";

const KEY = "ABC-1";
const chainOf = (env) => env.kit().chains.read(env.kit().chains.dirOf(env.kit().repository.identity, KEY));
const statesOf = (env) => chainOf(env).records.map((record) => `${record.state}:${record.session_id}`);
const escaped = (text) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

async function withLiveHead(t, state) {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: KEY, branch: "b1" })).exit, 0);
  const kit = env.kit();
  const dir = kit.chains.dirOf(kit.repository.identity, KEY);
  const head = kit.chains.read(dir).head;
  const creator = { pid: process.pid, start: processStart(env.exec, process.pid) };
  assert.equal((await kit.chains.append(dir, { head, record: newRecord(stateRecord(kit, head, { state, creator })) })).ok, true);
  return env;
}

for (const state of ["creating", "pruning"]) {
  test(`release by the session that holds a live ${state} head is refused and writes nothing`, async (t) => {
    const env = await withLiveHead(t, state);
    const before = statesOf(env);
    const refused = await dispatch(env, ["release", KEY], SESSION_A.id);
    assert.equal(refused.code, STALE_EXIT, refused.text);
    assert.match(refused.text, escaped(staleMessage(KEY)));
    assert.deepEqual(statesOf(env), before);
  });

  test(`adopt --confirm by another session over a live ${state} head is refused and writes nothing`, async (t) => {
    const env = await withLiveHead(t, state);
    const before = statesOf(env);
    const refused = await dispatch(env, ["adopt", KEY, "--confirm"], SESSION_B.id);
    assert.equal(refused.code, STALE_EXIT, refused.text);
    assert.match(refused.text, escaped(staleMessage(KEY)));
    assert.deepEqual(statesOf(env), before);
  });
}
