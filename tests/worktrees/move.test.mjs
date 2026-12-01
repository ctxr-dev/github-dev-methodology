import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { listAll } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/list.mjs";
import { moveRepositoryWork } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/move.mjs";
import { release, work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, makeEnv } from "./lib/env.mjs";

const OLD = { host: "github.com", owner: "acme", repo: "widgets" };
const NEW = { host: "github.com", owner: "acme", repo: "gadgets" };
const oldTree = (env) => join(env.home, "worktrees/github.com/acme/widgets/feat-abc-1");
const newTree = (env) => join(env.home, "worktrees/github.com/acme/gadgets/feat-abc-1");
const chainDir = (env, identity, key = "ABC-1") => join(env.home, "leases", identity.host, identity.owner, identity.repo, key);
const records = (env, identity, key = "ABC-1") => readdirSync(chainDir(env, identity, key)).sort().map((name) => JSON.parse(readFileSync(join(chainDir(env, identity, key), name), "utf8")));
const call = (env) => moveRepositoryWork({ ...env.runtime(), from: OLD, to: NEW });
const worktreeList = (env) => sh(env.repo, "worktree", "list", "--porcelain");

async function held(t) {
  const env = makeEnv(t);
  const made = await work(env.kit(), { key: "ABC-1", branch: "feat/abc-1" });
  assert.equal(made.exit, 0, made.lines.join("\n"));
  sh(env.repo, "remote", "set-url", "origin", "https://github.com/acme/gadgets.git");
  return env;
}

test("a held work item moves with its worktree, which stays locked with the calmer reason", async (t) => {
  const env = await held(t);
  const before = records(env, OLD);
  const moved = await call(env);
  assert.deepEqual(moved.worktrees, [{ from: oldTree(env), to: newTree(env) }]);
  assert.deepEqual(moved.chains, [{ key: "ABC-1", epochs: before.length }]);
  assert.ok(existsSync(newTree(env)));
  assert.equal(existsSync(oldTree(env)), false);
  assert.match(worktreeList(env), new RegExp(`worktree ${newTree(env)}\\n(?:.*\\n)*?locked calmer key=ABC-1`));
  assert.deepEqual(records(env, NEW), before.map((record) => ({ ...record, path: newTree(env) })));
  assert.equal(existsSync(chainDir(env, OLD)), false);
  const row = (await listAll(env.kit())).leased[0];
  assert.deepEqual({ key: row.key, state: row.state, path: row.path, epoch: row.epoch }, { key: "ABC-1", state: "held", path: newTree(env), epoch: before.length });
});

test("a released work item moves its lease chain even though its worktree is not locked", async (t) => {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: "ABC-1", branch: "feat/abc-1" })).exit, 0);
  assert.equal((await release(env.kit(), { key: "ABC-1" })).exit, 0);
  sh(env.repo, "remote", "set-url", "origin", "https://github.com/acme/gadgets.git");
  const before = records(env, OLD);
  await call(env);
  assert.deepEqual(readdirSync(chainDir(env, NEW)).sort(), ["1.json", "2.json", "3.json"]);
  assert.deepEqual(records(env, NEW), before.map((record) => ({ ...record, path: newTree(env) })));
  assert.equal(existsSync(chainDir(env, OLD)), false);
  assert.doesNotMatch(worktreeList(env), /locked/);
  assert.ok(existsSync(newTree(env)));
});

test("a worktree locked by someone else is never moved and nothing else moves either", async (t) => {
  for (const lock of [["--reason", "keep me"], []]) {
    const env = await held(t);
    sh(env.repo, "worktree", "unlock", oldTree(env));
    sh(env.repo, "worktree", "lock", ...lock, oldTree(env));
    const before = records(env, OLD);
    await assert.rejects(call(env), (error) => error.exitCode === 5 && /locked by something other than calmer/.test(error.message) && error.message.includes(oldTree(env)));
    assert.ok(existsSync(oldTree(env)));
    assert.equal(existsSync(newTree(env)), false);
    assert.deepEqual(records(env, OLD), before);
    assert.equal(existsSync(chainDir(env, NEW)), false);
  }
});

test("a lock reason that only starts with the calmer word is not calmer's lock", async (t) => {
  const env = await held(t);
  sh(env.repo, "worktree", "unlock", oldTree(env));
  sh(env.repo, "worktree", "lock", "--reason", "calmerish key=ABC-1", oldTree(env));
  await assert.rejects(call(env), (error) => error.exitCode === 5);
  assert.ok(existsSync(oldTree(env)));
});

test("a work item that is still being created or pruned blocks the move", async (t) => {
  for (const state of ["creating", "pruning"]) {
    const env = await held(t);
    const dir = chainDir(env, OLD);
    const head = JSON.parse(readFileSync(join(dir, "2.json"), "utf8"));
    const extra = state === "creating" ? { ...head, epoch: 3, state, creator_pid: process.pid, creator_start: "x" } : { ...head, epoch: 3, state };
    writeFileSync(join(dir, "3.json"), JSON.stringify(extra));
    await assert.rejects(call(env), (error) => error.exitCode === 5 && error.message.includes(state));
    assert.ok(existsSync(oldTree(env)));
    assert.equal(existsSync(chainDir(env, NEW)), false);
  }
});

function seedNewChain(env, name, change) {
  const record = records(env, OLD).find((item) => `${item.epoch}.json` === name);
  mkdirSync(chainDir(env, NEW), { recursive: true });
  writeFileSync(join(chainDir(env, NEW), name), `${JSON.stringify({ ...record, path: newTree(env), ...change }, null, 2)}\n`);
}

test("a different chain already under the new name blocks the move before anything changes", async (t) => {
  const env = await held(t);
  seedNewChain(env, "2.json", { session_id: "someone-else" });
  await assert.rejects(call(env), (error) => error.exitCode === 5 && /already has a lease chain for ABC-1/.test(error.message));
  assert.ok(existsSync(oldTree(env)));
  assert.equal(existsSync(newTree(env)), false);
  assert.equal(readdirSync(chainDir(env, OLD)).length, 2);
});

test("a move that stopped after writing the newest record resumes and ends with the same result", async (t) => {
  const env = await held(t);
  const before = records(env, OLD);
  seedNewChain(env, "2.json", {});
  const again = await call(env);
  assert.deepEqual(again.chains, [{ key: "ABC-1", epochs: before.length }]);
  assert.deepEqual(records(env, NEW), before.map((record) => ({ ...record, path: newTree(env) })));
  assert.equal(existsSync(chainDir(env, OLD)), false);
});

test("a move with nothing to move changes nothing", async (t) => {
  const env = makeEnv(t);
  const moved = await call(env);
  assert.deepEqual(moved, { worktrees: [], chains: [] });
  assert.equal(existsSync(join(env.home, "leases")), false);
});
