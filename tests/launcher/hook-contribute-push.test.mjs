import assert from "node:assert/strict";
import { mkdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { buildDecideContext } from "../../plugins/calmer/skills/calmer/scripts/clients/context.mjs";
import { productionContext } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-defaults.mjs";
import { gitIn } from "../seams/lib/repo.mjs";
import { CLIENTS, allLocks, hookWorld, judge } from "./lib/hook-world.mjs";

const NAMED = "calmer contribute send --apply";

function managedClone(home) {
  const clone = join(home, ".calmer/clones/github.com/ctxr-dev/calmer");
  mkdirSync(clone, { recursive: true });
  gitIn(clone, "init", "-q", "-b", "main");
  gitIn(clone, "remote", "add", "origin", "https://github.com/ctxr-dev/calmer.git");
  gitIn(clone, "remote", "add", "fork", "https://github.com/alex/calmer.git");
  gitIn(clone, "commit", "-q", "--allow-empty", "-m", "base");
  const parent = join(home, "worktrees/github.com/ctxr-dev/calmer");
  mkdirSync(parent, { recursive: true });
  gitIn(clone, "worktree", "add", "-q", "-b", "fix/x", join(parent, "fix-x"));
  return { clone: realpathSync(clone), worktree: realpathSync(join(parent, "fix-x")) };
}

test("the real hook denies a plain push from a managed clone on every client even when permissions.push is scoped", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("scoped") });
  const { clone, worktree } = managedClone(world.env.home);
  const calls = [
    [clone, "git push fork HEAD"],
    [worktree, "git push fork HEAD"],
    [world.worktree, `git -C ${worktree} push fork HEAD`],
  ];
  for (const { client } of CLIENTS) {
    for (const [cwd, command] of calls) {
      const answer = await judge(world, client, command, { cwd });
      assert.equal(answer.d, "deny", `${client}: ${command} in ${cwd}: ${answer.r}`);
      assert.ok(answer.r.includes(NAMED), `${client}: ${command}: ${answer.r}`);
    }
  }
});

test("the real hook does not apply that deny to a push from a repository that is not a managed clone", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("scoped") });
  managedClone(world.env.home);
  for (const { client } of CLIENTS) {
    const answer = await judge(world, client, "git push origin feat/x");
    assert.ok(!String(answer.r ?? "").includes(NAMED), `${client}: ${answer.r}`);
  }
});

test("the decide context of the hook carries the exec port, so the production context holds the contribute facts", () => {
  const exec = { run: () => ({ status: 0, stdout: "", stderr: "", error: null }) };
  const protectedFacts = { calmerHome: "/calmer", account: "/account", realpath: (path) => path };
  const ports = { exec, patterns: [], home: "/calmer", account: "/account", protectedFacts };
  const call = { cwd: "/work", mode: "default", hasUI: false };
  const context = buildDecideContext({ client: "claude", call, ports, env: {}, secretsOn: false, state: { setUp: true, permissions: {} } });
  assert.equal(context.exec, exec);
  assert.equal(typeof productionContext(context).contributeFacts, "function");
});
