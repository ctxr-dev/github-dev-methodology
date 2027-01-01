import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { REPO_STAMP, layerDoc, repoFile, write } from "../../config/lib/world.mjs";
import { dispatch } from "./dispatch.mjs";
import { git as sh, makeEnv } from "./env.mjs";

export const OLD = "github.com/acme/widgets";
export const NEW = "github.com/acme/gadgets";
export const KEYS = ["ABC-1", "ABC-2"];

export const treeOf = (env, id, key) => join(env.home, "worktrees", id, `feat-${key.toLowerCase()}`);
export const chainKeys = (env, id) => (existsSync(join(env.home, "leases", id)) ? readdirSync(join(env.home, "leases", id)).sort() : []);
export const listed = (env) => sh(env.repo, "worktree", "list", "--porcelain");
export const layerAt = (env, id) => existsSync(join(env.home, "repos", id, "config.json"));

export async function withLeases(t, prepare = () => {}) {
  const env = makeEnv(t);
  prepare(env);
  write(repoFile(env.home), layerDoc(REPO_STAMP, { "size.mode": "off" }, { active: true }));
  for (const key of KEYS) assert.equal((await dispatch(env, ["work", key, "--branch", `feat/${key.toLowerCase()}`])).code, 0);
  sh(env.repo, "remote", "set-url", "origin", "https://github.com/acme/gadgets.git");
  return env;
}

export async function plan(env, { cwd = env.repo, from = OLD } = {}) {
  const preview = await dispatch(env, ["config", "move", from, NEW], undefined, { cwd });
  const id = (preview.text.match(/--apply\s+([0-9a-f]{8,})/) ?? [])[1];
  assert.ok(id, preview.text);
  return id;
}

export const apply = (env, id, { cwd = env.repo, from = OLD } = {}) => dispatch(env, ["config", "move", from, NEW, "--apply", id], undefined, { cwd });

export function assertNothingMoved(env) {
  assert.deepEqual([chainKeys(env, OLD), chainKeys(env, NEW)], [KEYS, []]);
  assert.deepEqual([layerAt(env, OLD), layerAt(env, NEW)], [true, false]);
  assert.equal(existsSync(join(treeOf(env, OLD, "ABC-1"), ".git")), true);
  assert.equal(existsSync(treeOf(env, NEW, "ABC-1")), false);
}

export function assertMoved(env, applied, id) {
  assert.equal(applied.code, 0, applied.text);
  assert.deepEqual([chainKeys(env, OLD), chainKeys(env, NEW)], [[], KEYS]);
  assert.deepEqual([layerAt(env, OLD), layerAt(env, NEW)], [false, true]);
  for (const key of KEYS) {
    assert.equal(existsSync(join(treeOf(env, NEW, key), ".git")), true, `${key} is under the new name`);
    assert.equal(existsSync(treeOf(env, OLD, key)), false, `${key} is gone from the old name`);
    assert.match(listed(env), new RegExp(`worktree ${treeOf(env, NEW, key)}\\n(?:.*\\n)*?locked calmer key=${key}`));
  }
  assert.doesNotMatch(listed(env), /widgets/);
  assert.equal(existsSync(join(env.home, "previews", `${id}.json`)), false);
}
