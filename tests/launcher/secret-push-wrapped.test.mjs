import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { sharedAtomicOf } from "../../plugins/calmer/skills/calmer/scripts/clients/probe.mjs";
import { ASSETS_DIR } from "../../plugins/calmer/skills/calmer/scripts/core/config/context.mjs";
import { setKey } from "../../plugins/calmer/skills/calmer/scripts/core/config/layers.mjs";
import { loadRegistry } from "../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { commitFile, execFor, git, makeRepo } from "../secrets/controls/gitfix.mjs";
import { SEED } from "../seams/lib/masker.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { allLocks, hookWorld, payloadOf } from "./lib/hook-world.mjs";
import { masker } from "./lib/secret-env.mjs";
import { IDENTITY, homeWithMerge } from "./lib/scoped-home.mjs";

const CLIENT = "claude";
const WRAPPED = [
  "env git push origin HEAD",
  "env FOO=1 git push origin HEAD",
  "timeout 60 git push",
  "command git push",
  "/usr/bin/git push",
  "bash -c 'git push'",
  'sh -c "git push origin HEAD"',
  "sudo git push",
  "nice git push",
  "nohup git push",
  "time git push",
  "exec git push",
  'eval "git push"',
  "xargs git push",
  "git -C . push",
  "find . -exec git push origin HEAD \\;",
  "find . -ok git push origin HEAD \\;",
  "git push origin @",
];
const IN_MATCH_FOLDER = [
  "find . -execdir git push origin HEAD \\;",
  "find . -okdir git push origin HEAD \\;",
];
const SECRET = /seems to contain a secret/;
const PLAIN_PUSH = /run a plain git push/;
const ports = (world) => ({ account: world.home, home: world.home, identity: IDENTITY, exec: world.exec, masker, now: world.now, script: "/p/scripts/calmer.mjs", ...world.extra });

async function askWorld(t) {
  const home = await homeWithMerge(tmpDir(t, "wrapped-"), "ask");
  await setKey({ home, scope: "global", identity: IDENTITY, atomic: sharedAtomicOf(), registry: loadRegistry(join(ASSETS_DIR, "registry")), key: "permissions.push", value: "ask" });
  const { work } = makeRepo();
  git(work, "switch", "-q", "-c", "feat/x");
  commitFile(work, "src/config.txt", `token ${SEED}\n`);
  const payload = (command, cwd = work) => ({ session_id: "s1", cwd, tool_name: "Bash", tool_input: { command }, tool_use_id: "u1", has_ui: true });
  return { home, work, exec: execFor(home), now: Date.now, extra: {}, payload };
}

async function scopedWorld(t) {
  const world = await hookWorld(t, { permissions: allLocks("scoped") });
  const session = { client: CLIENT, id: "s1", agentKind: "main", parentId: null };
  commitFile(world.worktree, "src/config.txt", `token ${SEED}\n`);
  const payload = (command) => payloadOf(CLIENT, command, { cwd: world.worktree, session });
  return { home: world.env.home, work: world.worktree, exec: world.env.exec, now: () => world.env.clock.now, extra: { deadlineMs: 600000 }, payload };
}

const judge = (world, command, cwd) => runHook({ client: CLIENT, event: "PreToolUse", payload: world.payload(command, cwd), env: {}, ports: ports(world) });

for (const command of WRAPPED) {
  test(`a seeded commit is denied for ${command} when the lock asks`, async (t) => {
    const answer = await judge(await askWorld(t), command);
    assert.equal(answer.d, "deny");
    assert.match(answer.r, SECRET);
  });
  test(`a seeded commit is denied for ${command} when the lock allows`, async (t) => {
    const answer = await judge(await scopedWorld(t), command);
    assert.equal(answer.d, "deny");
    assert.match(answer.r, SECRET);
  });
}

for (const command of IN_MATCH_FOLDER) {
  test(`a push that runs in the folder of each match is denied closed for ${command} when the lock asks`, async (t) => {
    const answer = await judge(await askWorld(t), command);
    assert.equal(answer.d, "deny");
    assert.match(answer.r, PLAIN_PUSH);
  });
  test(`a push that runs in the folder of each match is denied closed for ${command} when the lock allows`, async (t) => {
    const answer = await judge(await scopedWorld(t), command);
    assert.equal(answer.d, "deny");
    assert.match(answer.r, PLAIN_PUSH);
  });
}

test("a push hidden under more wrappers than can be read is denied closed", async (t) => {
  const answer = await judge(await askWorld(t), `${"env ".repeat(10)}git push`);
  assert.equal(answer.d, "deny");
  assert.match(answer.r, PLAIN_PUSH);
});

test("a wrapped command that is no push is not denied", async (t) => {
  const answer = await judge(await askWorld(t), "env git status");
  assert.equal(answer.d, "allow");
});

test("an alias of push is read from the git config and its push is scanned", async (t) => {
  const world = await askWorld(t);
  git(world.work, "config", "alias.p", "push");
  const answer = await judge(world, "git p origin HEAD");
  assert.equal(answer.d, "deny");
  assert.match(answer.r, SECRET);
});

test("git -C names the repository of the push even when the call runs in another folder", async (t) => {
  const world = await askWorld(t);
  const answer = await judge(world, `git -C ${world.work} push origin HEAD`, tmpDir(t, "elsewhere-"));
  assert.equal(answer.d, "deny");
  assert.match(answer.r, SECRET);
});
