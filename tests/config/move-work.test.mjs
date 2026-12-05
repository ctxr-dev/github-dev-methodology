import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { release, work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, makeEnv } from "../worktrees/lib/env.mjs";
import { applyMove, planMove } from "./lib/move.mjs";
import { REPO_STAMP, layerDoc, read, repoFile, write } from "./lib/world.mjs";

const OLD = "github.com/acme/widgets";
const NEW = "github.com/acme/gadgets";
const oldTree = (env) => join(env.home, "worktrees", OLD, "feat-abc-1");
const newTree = (env) => join(env.home, "worktrees", NEW, "feat-abc-1");
const chainDir = (env, id) => join(env.home, "leases", id, "ABC-1");
const text = (result) => result.lines.join("\n");

async function configured(t, { released = false } = {}) {
  const env = makeEnv(t);
  write(repoFile(env.home), layerDoc(REPO_STAMP, { "size.mode": "off" }, { active: true }));
  assert.equal((await work(env.kit(), { key: "ABC-1", branch: "feat/abc-1" })).exit, 0);
  if (released) assert.equal((await release(env.kit(), { key: "ABC-1" })).exit, 0);
  sh(env.repo, "remote", "set-url", "origin", "https://github.com/acme/gadgets.git");
  return env;
}

const ctxOf = (env) => ({ home: env.home, cwd: env.repo, exec: env.exec, atomic: env.atomic, mask: env.masker.mask, masker: env.masker });
const plan = (env) => planMove(ctxOf(env), OLD, NEW);
const apply = (env, id) => applyMove(ctxOf(env), OLD, NEW, id);
const move = async (env) => apply(env, await plan(env));

test("config move carries a held lease, its calmer-locked worktree and the layer to the new name", async (t) => {
  const env = await configured(t);
  const chain = readdirSync(chainDir(env, OLD)).sort();
  const result = await move(env);
  assert.equal(result.exit, EXIT.ok, text(result));
  assert.ok(text(result).includes(`moved the worktree ${oldTree(env)} to ${newTree(env)}`));
  assert.deepEqual(read(join(env.home, "repos", NEW, "config.json")), layerDoc(`repo:${NEW}`, { "size.mode": "off" }, { active: true }));
  assert.equal(existsSync(repoFile(env.home)), false);
  assert.deepEqual(readdirSync(chainDir(env, NEW)).sort(), chain);
  assert.equal(existsSync(chainDir(env, OLD)), false);
  assert.equal(JSON.parse(readFileSync(join(chainDir(env, NEW), "2.json"), "utf8")).path, newTree(env));
  assert.match(sh(env.repo, "worktree", "list", "--porcelain"), new RegExp(`worktree ${newTree(env)}\\n(?:.*\\n)*?locked calmer key=ABC-1`));
});

test("config move carries the lease chain of a released work item", async (t) => {
  const env = await configured(t, { released: true });
  const chain = readdirSync(chainDir(env, OLD)).sort();
  const result = await move(env);
  assert.equal(result.exit, EXIT.ok, text(result));
  assert.deepEqual(readdirSync(chainDir(env, NEW)).sort(), chain);
  assert.equal(existsSync(chainDir(env, OLD)), false);
  assert.ok(existsSync(newTree(env)));
});

test("config move leaves everything alone when a worktree is locked by someone else", async (t) => {
  const env = await configured(t);
  sh(env.repo, "worktree", "unlock", oldTree(env));
  sh(env.repo, "worktree", "lock", "--reason", "keep me", oldTree(env));
  const chain = readdirSync(chainDir(env, OLD)).sort();
  const result = await move(env);
  assert.equal(result.exit, EXIT.conflict);
  assert.match(text(result), /locked by something other than calmer/);
  assert.ok(existsSync(oldTree(env)));
  assert.equal(existsSync(newTree(env)), false);
  assert.equal(existsSync(repoFile(env.home)), true);
  assert.equal(existsSync(join(env.home, "repos", NEW, "config.json")), false);
  assert.deepEqual(readdirSync(chainDir(env, OLD)).sort(), chain);
  assert.equal(existsSync(chainDir(env, NEW)), false);
});

test("config move keeps the layer under the old name and the preview when the work cannot move, and the same apply finishes", async (t) => {
  const env = await configured(t);
  sh(env.repo, "worktree", "unlock", oldTree(env));
  sh(env.repo, "worktree", "lock", "--reason", "keep me", oldTree(env));
  const id = await plan(env);
  assert.equal((await apply(env, id)).exit, EXIT.conflict);
  assert.equal(existsSync(repoFile(env.home)), true);
  sh(env.repo, "worktree", "unlock", oldTree(env));
  sh(env.repo, "worktree", "lock", "--reason", "calmer key=ABC-1", oldTree(env));
  const again = await apply(env, id);
  assert.equal(again.exit, EXIT.ok, text(again));
  assert.ok(existsSync(newTree(env)));
  assert.equal(existsSync(repoFile(env.home)), false);
});

function failingOnceAt(env, path) {
  let failed = false;
  const removeKind = (kind, file) => {
    if (file === path && !failed) {
      failed = true;
      throw new Error("stopped after the new layer was written");
    }
    return env.atomic.removeKind(kind, file);
  };
  return { ...ctxOf(env), atomic: { ...env.atomic, removeKind } };
}

test("config move that stops after the new layer is written finishes on the same apply and removes the old layer last", async (t) => {
  const env = await configured(t);
  const id = await plan(env);
  await assert.rejects(applyMove(failingOnceAt(env, repoFile(env.home)), OLD, NEW, id), /stopped after the new layer was written/);
  assert.equal(existsSync(repoFile(env.home)), true);
  assert.equal(existsSync(join(env.home, "repos", NEW, "config.json")), true);
  const again = await apply(env, id);
  assert.equal(again.exit, EXIT.ok, text(again));
  assert.equal(existsSync(repoFile(env.home)), false);
  assert.deepEqual(read(join(env.home, "repos", NEW, "config.json")), layerDoc(`repo:${NEW}`, { "size.mode": "off" }, { active: true }));
  assert.ok(existsSync(newTree(env)));
});

test("config move refuses a new name whose layer differs from the old one", async (t) => {
  const env = await configured(t);
  const id = await plan(env);
  write(join(env.home, "repos", NEW, "config.json"), layerDoc(`repo:${NEW}`, { "size.mode": "on" }, { active: true }));
  const result = await apply(env, id);
  assert.equal(result.exit, EXIT.conflict, text(result));
  assert.match(text(result), /already has a repository layer/);
  assert.equal(existsSync(repoFile(env.home)), true);
});
