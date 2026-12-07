import assert from "node:assert/strict";
import { test } from "node:test";
import { sharedAtomicOf } from "../../plugins/calmer/skills/calmer/scripts/clients/probe.mjs";
import { UPSTREAM_TARGET } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { ensureKey } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { recordRemote, urlIdentity } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs";
import { gitIn } from "../seams/lib/repo.mjs";
import { CLIENTS, WORLD_REPO, allLocks, hookWorld, judge } from "./lib/hook-world.mjs";

const NAMED = "calmer contribute send --apply";
const RECORDED_URL = "https://github.com/alex/calmer.git";
const REMOTE_URL = "https://github.com/Alex/Calmer.git";
const PUSHES = ["git push fork HEAD", "git push origin HEAD", `git push ${REMOTE_URL} HEAD`];
const GUARD_PAUSED = { guard: { active: true, until: "2099-01-01T00:00:00.000Z" }, secrets: { active: false, until: null } };

async function recordFork(world, repo = UPSTREAM_TARGET) {
  const atomic = sharedAtomicOf();
  const key = await ensureKey({ home: world.env.home, atomic });
  await recordRemote({ home: world.env.home, atomic, key, repo, name: "fork", urlId: urlIdentity(RECORDED_URL) });
}

const addForkRemote = (world) => gitIn(world.worktree, "remote", "add", "fork", REMOTE_URL);

const namedIn = (answer) => String(answer.r ?? "").includes(NAMED);

test("the real hook denies a plain push once a fork is recorded, from a repository that has the fork as a remote, whatever the case of its url", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("scoped") });
  addForkRemote(world);
  await recordFork(world);
  for (const { client } of CLIENTS) {
    for (const command of PUSHES) {
      const answer = await judge(world, client, command);
      assert.equal(answer.d, "deny", `${client}: ${command}: ${answer.r}`);
      assert.ok(namedIn(answer), `${client}: ${command}: ${answer.r}`);
    }
  }
});

test("the real hook denies the same pushes while the guard is paused", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("scoped") });
  addForkRemote(world);
  await recordFork(world);
  for (const { client } of CLIENTS) {
    for (const command of PUSHES) {
      const answer = await judge(world, client, command, { ports: { switches: GUARD_PAUSED } });
      assert.equal(answer.d, "deny", `${client}: ${command}: ${answer.r}`);
      assert.ok(namedIn(answer), `${client}: ${command}: ${answer.r}`);
    }
  }
});

test("with no fork recorded the same pushes are not denied as plain pushes to the fork", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("scoped") });
  addForkRemote(world);
  for (const { client } of CLIENTS) {
    for (const command of PUSHES) assert.ok(!namedIn(await judge(world, client, command)), `${client}: ${command}`);
  }
});

test("a remote that a project names fork is not the fork of the upstream, so a push to it is not denied as a plain push to the fork", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("scoped") });
  addForkRemote(world);
  await recordFork(world, WORLD_REPO);
  for (const { client } of CLIENTS) {
    for (const command of PUSHES) assert.ok(!namedIn(await judge(world, client, command)), `${client}: ${command}`);
  }
});

test("a recorded fork does not deny a push from a repository that has no remote for it", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("scoped") });
  await recordFork(world);
  for (const { client } of CLIENTS) {
    const answer = await judge(world, client, "git push origin feat/x");
    assert.ok(!namedIn(answer), `${client}: ${answer.r}`);
  }
});
