import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_STAMP, layerDoc, repoFile, write } from "../config/lib/world.mjs";
import { dispatch } from "./lib/dispatch.mjs";
import { git as sh, makeEnv } from "./lib/env.mjs";

const OLD = "github.com/acme/widgets";
const NEW = "github.com/acme/gadgets";
const treeOf = (env, id, folder) => join(env.home, "worktrees", id, folder);
const chainKeys = (env, id) => (existsSync(join(env.home, "leases", id)) ? readdirSync(join(env.home, "leases", id)).sort() : []);
const listed = (env) => sh(env.repo, "worktree", "list", "--porcelain");

async function withLeases(t, { release = [] } = {}) {
  const env = makeEnv(t);
  write(repoFile(env.home), layerDoc(REPO_STAMP, { "size.mode": "off" }, { active: true }));
  for (const key of ["ABC-1", "ABC-2"]) assert.equal((await dispatch(env, ["work", key, "--branch", `feat/${key.toLowerCase()}`])).code, 0);
  for (const key of release) assert.equal((await dispatch(env, ["release", key])).code, 0);
  return env;
}

function gone(env, folder) {
  rmSync(treeOf(env, OLD, folder), { recursive: true, force: true });
  sh(env.repo, "remote", "set-url", "origin", "https://github.com/acme/gadgets.git");
}

async function previewThenApply(env) {
  const preview = await dispatch(env, ["config", "move", OLD, NEW]);
  const id = (preview.text.match(/--apply\s+([0-9a-f]{8,})/) ?? [])[1];
  assert.ok(id, preview.text);
  return dispatch(env, ["config", "move", OLD, NEW, "--apply", id]);
}

test("a held lease whose folder is gone, still listed by git, moves with the other worktrees", async (t) => {
  const env = await withLeases(t);
  gone(env, "feat-abc-2");
  const applied = await previewThenApply(env);
  assert.equal(applied.code, 0, applied.text);
  assert.deepEqual([chainKeys(env, OLD), chainKeys(env, NEW)], [[], ["ABC-1", "ABC-2"]]);
  assert.equal(existsSync(join(treeOf(env, NEW, "feat-abc-1"), ".git")), true);
  assert.doesNotMatch(listed(env), /widgets/);
  const again = await dispatch(env, ["work", "ABC-2", "--branch", "feat/abc-2"]);
  assert.equal(again.code, 0, again.text);
  assert.equal(existsSync(join(treeOf(env, NEW, "feat-abc-2"), ".git")), true);
});

test("a released lease whose folder is gone, listed by git as prunable, moves", async (t) => {
  const env = await withLeases(t, { release: ["ABC-2"] });
  gone(env, "feat-abc-2");
  assert.match(listed(env), /prunable/);
  const applied = await previewThenApply(env);
  assert.equal(applied.code, 0, applied.text);
  assert.deepEqual([chainKeys(env, OLD), chainKeys(env, NEW)], [[], ["ABC-1", "ABC-2"]]);
  assert.doesNotMatch(listed(env), /widgets/);
});

test("a gone worktree locked by someone else stops the whole move before the live one moves", async (t) => {
  const env = await withLeases(t);
  gone(env, "feat-abc-2");
  const path = treeOf(env, OLD, "feat-abc-2");
  sh(env.repo, "worktree", "unlock", path);
  sh(env.repo, "worktree", "lock", "--reason", "keep me", path);
  const refused = await previewThenApply(env);
  assert.equal(refused.code, 5, refused.text);
  assert.match(refused.text, /is locked by something other than calmer/);
  assert.equal(existsSync(join(treeOf(env, OLD, "feat-abc-1"), ".git")), true);
  assert.deepEqual([chainKeys(env, OLD), chainKeys(env, NEW)], [["ABC-1", "ABC-2"], []]);
});

test("a leftover folder that git does not list says what to do when the move runs inside the repository", async (t) => {
  const env = await withLeases(t, { release: ["ABC-2"] });
  const path = treeOf(env, OLD, "feat-abc-2");
  sh(env.repo, "worktree", "remove", "--force", path);
  mkdirSync(path, { recursive: true });
  writeFileSync(join(path, "left.txt"), "x\n");
  sh(env.repo, "remote", "set-url", "origin", "https://github.com/acme/gadgets.git");
  const refused = await previewThenApply(env);
  assert.equal(refused.code, 5, refused.text);
  assert.match(refused.text, new RegExp(`${path} exists but is not a worktree of this repository: remove or rename it`));
  assert.doesNotMatch(refused.text, /run this from inside the repository/);
  assert.deepEqual([chainKeys(env, OLD), chainKeys(env, NEW)], [["ABC-1", "ABC-2"], []]);
});
