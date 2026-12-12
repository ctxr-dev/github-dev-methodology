import assert from "node:assert/strict";
import { test } from "node:test";
import { sharedAtomicOf } from "../../plugins/calmer/skills/calmer/scripts/clients/probe.mjs";
import { UPSTREAM_TARGET } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { ensureKey } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { recordRemote, urlIdentity } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs";
import { gitIn } from "../seams/lib/repo.mjs";
import { CLIENTS, allLocks, hookWorld, judge } from "./lib/hook-world.mjs";

const NAMED = "calmer contribute send --apply";
const SPELLINGS = Object.freeze([
  "ssh://git@ssh.github.com:443/alex/calmer.git",
  "git@ssh.github.com:alex/calmer.git",
  "https://www.github.com/alex/calmer.git",
  "https://x.github.com/alex/calmer.git",
  "https://github.com./alex/calmer.git",
  "https://github.com/alex%2Fcalmer.git",
  "https://github.com/alex/%63almer.git",
]);

async function recordFork(world) {
  const atomic = sharedAtomicOf();
  const key = await ensureKey({ home: world.env.home, atomic });
  await recordRemote({ home: world.env.home, atomic, key, repo: UPSTREAM_TARGET, name: "fork", urlId: urlIdentity("https://github.com/alex/calmer.git") });
}

async function forkWorld(t) {
  const world = await hookWorld(t, { permissions: allLocks("scoped") });
  SPELLINGS.forEach((spelling, index) => gitIn(world.worktree, "remote", "add", `fork${index}`, spelling));
  await recordFork(world);
  return world;
}

test("the real hook denies a plain push to a remote of the fork whatever the host of its url is spelled", async (t) => {
  const world = await forkWorld(t);
  for (const { client } of CLIENTS) {
    for (let index = 0; index < SPELLINGS.length; index += 1) {
      const answer = await judge(world, client, `git push fork${index} HEAD`);
      assert.equal(answer.d, "deny", `${client}: ${SPELLINGS[index]}: ${answer.r}`);
      assert.ok(String(answer.r ?? "").includes(NAMED), `${client}: ${SPELLINGS[index]}: ${answer.r}`);
    }
  }
});

test("the real hook denies a push that names the url of the fork whatever the host of that url is spelled", async (t) => {
  const world = await forkWorld(t);
  for (const { client } of CLIENTS) {
    for (const spelling of SPELLINGS) {
      const answer = await judge(world, client, `git push ${spelling} HEAD`);
      assert.equal(answer.d, "deny", `${client}: ${spelling}: ${answer.r}`);
      assert.ok(String(answer.r ?? "").includes(NAMED), `${client}: ${spelling}: ${answer.r}`);
    }
  }
});

test("a url on a host that only ends in the letters of github.com is not the fork", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("scoped") });
  gitIn(world.worktree, "remote", "add", "decoy", "https://github.com.evil.example/alex/calmer.git");
  await recordFork(world);
  for (const { client } of CLIENTS) {
    const answer = await judge(world, client, "git push decoy HEAD");
    assert.ok(!String(answer.r ?? "").includes(NAMED), `${client}: ${answer.r}`);
  }
});
