import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { moveRepositoryWork } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/move.mjs";
import { work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, makeEnv } from "./lib/env.mjs";

const OLD = { host: "github.com", owner: "acme", repo: "widgets" };
const NEW = { host: "github.com", owner: "acme", repo: "gadgets" };
const oldTree = (env, folder) => join(env.home, "worktrees/github.com/acme/widgets", folder);
const newTree = (env, folder) => join(env.home, "worktrees/github.com/acme/gadgets", folder);
const chainDir = (env, identity, key) => join(env.home, "leases", identity.host, identity.owner, identity.repo, key);
const listed = (env) => sh(env.repo, "worktree", "list", "--porcelain").split("\n").filter((line) => line.startsWith("worktree ")).map((line) => line.slice(9));

async function twoHeld(t) {
  const env = makeEnv(t);
  for (const [key, branch] of [["ABC-1", "feat/abc-1"], ["ABC-2", "feat/abc-2"]]) assert.equal((await work(env.kit(), { key, branch })).exit, 0);
  sh(env.repo, "remote", "set-url", "origin", "https://github.com/acme/gadgets.git");
  return env;
}

async function refusedAndUntouched(env, occupiedFolder) {
  const before = listed(env);
  await assert.rejects(
    moveRepositoryWork({ ...env.runtime(), from: OLD, to: NEW }),
    (error) => error.exit === 5 && error.message.includes(newTree(env, occupiedFolder)) && /already exists/.test(error.message),
  );
  assert.deepEqual(listed(env), before);
  assert.equal(existsSync(chainDir(env, NEW, "ABC-1")), false);
  assert.equal(existsSync(chainDir(env, NEW, "ABC-2")), false);
  assert.equal(readdirSync(chainDir(env, OLD, "ABC-2")).length > 0, true);
}

test("an empty folder at the new worktree path stops the whole move before any worktree moves", async (t) => {
  const env = await twoHeld(t);
  mkdirSync(newTree(env, "feat-abc-2"), { recursive: true });
  await refusedAndUntouched(env, "feat-abc-2");
});

test("a folder with a file at the new worktree path stops the whole move before any worktree moves", async (t) => {
  const env = await twoHeld(t);
  mkdirSync(newTree(env, "feat-abc-1"), { recursive: true });
  writeFileSync(join(newTree(env, "feat-abc-1"), "keep.txt"), "x");
  await refusedAndUntouched(env, "feat-abc-1");
  assert.equal(readdirSync(newTree(env, "feat-abc-1")).join(), "keep.txt");
});

test("a git that nests the worktree in a folder made after the check fails the move and puts the worktree back", async (t) => {
  const env = await twoHeld(t);
  const racing = { ...env.exec, run: (command, args, options) => {
    const at = args.indexOf("move");
    if (at > 0 && args[at - 1] === "worktree" && args.at(-1) === newTree(env, "feat-abc-1")) mkdirSync(args.at(-1), { recursive: true });
    return env.exec.run(command, args, options);
  } };
  await assert.rejects(
    moveRepositoryWork({ ...env.runtime(), exec: racing, from: OLD, to: NEW }),
    (error) => error.exit === 1 && error.message.includes(`git did not put the worktree ${oldTree(env, "feat-abc-1")} at ${newTree(env, "feat-abc-1")}`) && error.message.includes(`put back at ${oldTree(env, "feat-abc-1")}`),
  );
  assert.ok(listed(env).includes(oldTree(env, "feat-abc-1")));
  assert.equal(listed(env).some((path) => path.startsWith(newTree(env, "feat-abc-1"))), false);
  assert.equal(existsSync(chainDir(env, NEW, "ABC-1")), false);
  assert.ok(existsSync(chainDir(env, OLD, "ABC-1")));
});

test("a dangling link at the new worktree path stops the whole move as well", async (t) => {
  const env = await twoHeld(t);
  mkdirSync(join(env.home, "worktrees/github.com/acme/gadgets"), { recursive: true });
  symlinkSync(join(env.base, "nowhere"), newTree(env, "feat-abc-2"));
  await refusedAndUntouched(env, "feat-abc-2");
});
