import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { resetMasker } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { VANISHED } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/repair.mjs";
import { FIRST_SESSION, SECOND_SESSION, dispatch } from "./lib/dispatch.mjs";
import { git as sh, makeEnv } from "./lib/env.mjs";

afterEach(() => resetMasker());

const treeOf = (env) => join(env.home, "worktrees/github.com/acme/widgets/b1");
const headOf = (env) => env.kit().chains.read(env.kit().chains.dirOf(env.kit().repository.identity, "ABC-1")).head;
const listed = (env) => sh(env.repo, "worktree", "list", "--porcelain");
const registered = (env) => (listed(env).match(/^worktree /gm) ?? []).length;

async function leasedThenDeleted(t) {
  const env = makeEnv(t);
  assert.equal((await dispatch(env, ["work", "ABC-1", "--branch", "b1"])).code, 0);
  rmSync(treeOf(env), { recursive: true, force: true });
  return env;
}

test("work by the holder after its folder was deleted by hand makes the folder again", async (t) => {
  const env = await leasedThenDeleted(t);
  const again = await dispatch(env, ["work", "ABC-1", "--branch", "b1"]);
  assert.equal(again.code, 0);
  assert.equal(existsSync(join(treeOf(env), ".git")), true);
  assert.match(listed(env), /locked calmer key=ABC-1/);
  assert.doesNotMatch(listed(env), /prunable/);
  assert.equal(registered(env), 2);
  assert.deepEqual([headOf(env).state, headOf(env).epoch], ["held", 4]);
});

test("work after release makes a folder again that is still gone", async (t) => {
  const env = await leasedThenDeleted(t);
  assert.equal((await dispatch(env, ["release", "ABC-1"])).code, 0);
  const again = await dispatch(env, ["work", "ABC-1", "--branch", "b1"]);
  assert.equal(again.code, 0);
  assert.equal(existsSync(join(treeOf(env), ".git")), true);
  assert.match(listed(env), /locked calmer key=ABC-1/);
  assert.equal(registered(env), 2);
  assert.equal(headOf(env).state, "held");
});

test("adopt by another session refuses a lease whose folder is gone and leaves the lease alone", async (t) => {
  const env = await leasedThenDeleted(t);
  const before = headOf(env);
  const taken = await dispatch(env, ["adopt", "ABC-1", "--confirm"], SECOND_SESSION);
  assert.equal(taken.code, 1);
  assert.match(taken.text, new RegExp(VANISHED));
  assert.match(taken.text, new RegExp(`the \\S+ session ${FIRST_SESSION} that holds the lease runs calmer work ABC-1 to make the folder again`));
  assert.deepEqual([headOf(env).epoch, headOf(env).session_id], [before.epoch, before.session_id]);
});

test("adopt by the holder refuses a lease whose folder is gone", async (t) => {
  const env = await leasedThenDeleted(t);
  const taken = await dispatch(env, ["adopt", "ABC-1"]);
  assert.equal(taken.code, 1);
  assert.match(taken.text, new RegExp(VANISHED));
  assert.equal(headOf(env).epoch, 2);
});

test("work by another session names the holder and not adopt when the folder is gone", async (t) => {
  const env = await leasedThenDeleted(t);
  const refused = await dispatch(env, ["work", "ABC-1", "--branch", "b1"], SECOND_SESSION);
  assert.equal(refused.code, 4);
  assert.match(refused.text, /its folder \S+ is gone: that session runs calmer work ABC-1/);
  assert.doesNotMatch(refused.text, /run calmer adopt/);
  assert.equal(headOf(env).epoch, 2);
});

test("adopt after release refuses a lease whose folder is gone and says that work makes a new one", async (t) => {
  const env = await leasedThenDeleted(t);
  assert.equal((await dispatch(env, ["release", "ABC-1"])).code, 0);
  const taken = await dispatch(env, ["adopt", "ABC-1"], SECOND_SESSION);
  assert.equal(taken.code, 1);
  assert.match(taken.text, /nothing to adopt for ABC-1: git lists \S+ but the folder is gone; calmer work ABC-1 makes a new one/);
});
