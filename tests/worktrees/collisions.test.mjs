import assert from "node:assert/strict";
import { existsSync, readdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { adopt } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/adopt.mjs";
import { work } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
import { git as sh, makeEnv } from "./lib/env.mjs";

const LAYOUT = (env) => join(env.home, "worktrees/github.com/acme/widgets");

test("two branch names that map to one folder never share it and the second claim writes nothing", async (t) => {
  const env = makeEnv(t);
  assert.equal((await work(env.kit(), { key: "ABC-1", branch: "a/b" })).exit, 0);
  const second = await work(env.kit(), { key: "ABC-2", branch: "a-b" });
  assert.equal(second.exit, 1);
  assert.match(second.lines[0], /is the worktree of ABC-1: choose another branch name/);
  const kit = env.kit();
  assert.equal(kit.chains.read(kit.chains.dirOf(kit.repository.identity, "ABC-2")).records.length, 0);
  assert.deepEqual(readdirSync(LAYOUT(env)), ["a-b"]);
  assert.equal(sh(env.repo, "branch", "--list", "a-b"), "");
});

test("two live sessions of one client on one worktree ask once and the held lease stays until confirmed", async (t) => {
  const env = makeEnv(t);
  await work(env.kit(), { key: "ABC-3", branch: "b3" });
  const sibling = { client: "claude", id: "sess-A2", agentKind: "main", parentId: null };
  const asked = await adopt(env.kit(sibling), { key: "ABC-3" });
  assert.equal(asked.exit, 4);
  assert.match(asked.lines[0], /another session holds it/);
  const kit = env.kit();
  assert.equal(kit.chains.read(kit.chains.dirOf(kit.repository.identity, "ABC-3")).head.session_id, "sess-A");
  const subagent = { client: "claude", id: "child-1", agentKind: "subagent", parentId: "sess-A" };
  assert.equal((await adopt(env.kit(subagent), { key: "ABC-3" })).exit, 0);
});

test("a calmer-locked worktree survives git worktree prune even when its folder is away", async (t) => {
  const env = makeEnv(t);
  await work(env.kit(), { key: "ABC-4", branch: "b4" });
  const path = join(LAYOUT(env), "b4");
  const away = join(env.base, "away");
  renameSync(path, away);
  sh(env.repo, "worktree", "prune");
  assert.match(sh(env.repo, "worktree", "list", "--porcelain"), /locked calmer key=ABC-4/);
  renameSync(away, path);
  assert.equal(existsSync(join(path, "README.md")), true);
});
