import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_STAMP, layerDoc, repoFile, write } from "../config/lib/world.mjs";
import { dispatch } from "./lib/dispatch.mjs";
import { git as sh, makeEnv } from "./lib/env.mjs";

const OLD = "github.com/acme/widgets";
const NEW = "github.com/acme/gadgets";
const KEYS = ["ABC-1", "ABC-2"];
const treeOf = (env, id, key) => join(env.home, "worktrees", id, `feat-${key.toLowerCase()}`);
const chainKeys = (env, id) => (existsSync(join(env.home, "leases", id)) ? readdirSync(join(env.home, "leases", id)).sort() : []);
const listed = (env) => sh(env.repo, "worktree", "list", "--porcelain");
const layerAt = (env, id) => existsSync(join(env.home, "repos", id, "config.json"));

async function withLeases(t) {
  const env = makeEnv(t);
  write(repoFile(env.home), layerDoc(REPO_STAMP, { "size.mode": "off" }, { active: true }));
  for (const key of KEYS) assert.equal((await dispatch(env, ["work", key, "--branch", `feat/${key.toLowerCase()}`])).code, 0);
  sh(env.repo, "remote", "set-url", "origin", "https://github.com/acme/gadgets.git");
  return env;
}

async function plan(env, cwd) {
  const preview = await dispatch(env, ["config", "move", OLD, NEW], undefined, { cwd });
  const id = (preview.text.match(/--apply\s+([0-9a-f]{8,})/) ?? [])[1];
  assert.ok(id, preview.text);
  return id;
}

const apply = (env, id, cwd) => dispatch(env, ["config", "move", OLD, NEW, "--apply", id], undefined, { cwd });

function assertMoved(env, applied, id) {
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

test("a move planned and applied from inside the held worktree moves everything and exits 0", async (t) => {
  const env = await withLeases(t);
  const inside = treeOf(env, OLD, "ABC-1");
  const id = await plan(env, inside);
  assertMoved(env, await apply(env, id, inside), id);
});

test("a move applied from a subfolder of the held worktree moves everything and exits 0", async (t) => {
  const env = await withLeases(t);
  const sub = join(treeOf(env, OLD, "ABC-2"), "src", "deep");
  mkdirSync(sub, { recursive: true });
  const id = await plan(env, sub);
  assertMoved(env, await apply(env, id, sub), id);
});

test("a move planned in the repository and applied from inside the held worktree moves everything and exits 0", async (t) => {
  const env = await withLeases(t);
  const id = await plan(env, env.repo);
  assertMoved(env, await apply(env, id, treeOf(env, OLD, "ABC-1")), id);
});

test("a move applied from the repository moves everything and exits 0", async (t) => {
  const env = await withLeases(t);
  const id = await plan(env, env.repo);
  assertMoved(env, await apply(env, id, env.repo), id);
});
