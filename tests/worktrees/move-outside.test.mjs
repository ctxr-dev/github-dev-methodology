import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { LeaseError } from "../../plugins/calmer/skills/calmer/scripts/core/leases/record.mjs";
import { moveRepositoryWork } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/move.mjs";
import { work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, makeEnv } from "./lib/env.mjs";

const OLD = { host: "github.com", owner: "acme", repo: "widgets" };
const NEW = { host: "github.com", owner: "acme", repo: "gadgets" };
const oldTree = (env) => join(env.home, "worktrees/github.com/acme/widgets/feat-abc-1");
const chainDir = (env, identity) => join(env.home, "leases", identity.host, identity.owner, identity.repo, "ABC-1");
const recordsOf = (env, identity) => readdirSync(chainDir(env, identity)).sort().map((name) => readFileSync(join(chainDir(env, identity), name), "utf8"));

async function held(t) {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: "ABC-1", branch: "feat/abc-1" })).exit, 0);
  sh(env.repo, "remote", "set-url", "origin", "https://github.com/acme/gadgets.git");
  return env;
}

function otherRepository(env) {
  const folder = join(env.base, "other");
  mkdirSync(folder);
  sh(folder, "init", "-q", "-b", "main");
  return folder;
}

const moveOutcome = (env, options = {}) => moveRepositoryWork({ ...env.runtime(), ...options, from: OLD, to: NEW }).then((moved) => ({ moved }), (error) => ({ error }));

async function refusedFrom(env, cwd) {
  const before = recordsOf(env, OLD);
  await assert.rejects(moveRepositoryWork({ ...env.runtime(), cwd, from: OLD, to: NEW }), (error) => {
    assert.ok(error instanceof LeaseError);
    assert.equal(error.exit, 5);
    assert.match(error.message, new RegExp(`${oldTree(env)} is not a worktree of the repository in ${cwd}: run this from inside the repository, so that the worktree moves with its lease`));
    return true;
  });
  assert.equal(existsSync(oldTree(env)), true);
  assert.deepEqual(recordsOf(env, OLD), before);
  assert.equal(existsSync(chainDir(env, NEW)), false);
}

test("a move run from a folder that is not a repository refuses and moves neither lease nor worktree", async (t) => {
  const env = await held(t);
  const outside = join(env.base, "elsewhere");
  mkdirSync(outside);
  await refusedFrom(env, outside);
});

test("a move run from inside another repository refuses and moves neither lease nor worktree", async (t) => {
  const env = await held(t);
  await refusedFrom(env, otherRepository(env));
});

test("a move run from inside the repository still moves the worktree with its lease", async (t) => {
  const env = await held(t);
  const { moved, error } = await moveOutcome(env);
  assert.equal(error, undefined, error?.message);
  assert.equal(moved.worktrees.length, 1);
  assert.equal(existsSync(oldTree(env)), false);
});

test("a move of a repository whose leased worktree folder is gone needs no repository", async (t) => {
  const env = await held(t);
  sh(env.repo, "worktree", "unlock", oldTree(env));
  sh(env.repo, "worktree", "remove", "--force", oldTree(env));
  const outside = join(env.base, "elsewhere");
  mkdirSync(outside);
  const { moved, error } = await moveOutcome(env, { cwd: outside });
  assert.equal(error, undefined, error?.message);
  assert.deepEqual(moved.worktrees, []);
  assert.equal(moved.chains.length, 1);
});
