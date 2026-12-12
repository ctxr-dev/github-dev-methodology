import assert from "node:assert/strict";
import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { sharedAtomicOf } from "../../plugins/calmer/skills/calmer/scripts/clients/probe.mjs";
import { ASSETS_DIR } from "../../plugins/calmer/skills/calmer/scripts/core/config/context.mjs";
import { setKey } from "../../plugins/calmer/skills/calmer/scripts/core/config/layers.mjs";
import { sentinelPath } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { loadRegistry } from "../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { SESSION_A, SESSION_B, fenceEnv } from "../launcher/lib/fence-env.mjs";
import { CODEX_SESSION, WORLD_IDENTITY, allLocks, hookWorld } from "../launcher/lib/hook-world.mjs";
import { masker } from "../launcher/lib/secret-env.mjs";
import { seedDriftState } from "../launcher/lib/scoped-home.mjs";

const HOLDERS = { claude: SESSION_A, codex: CODEX_SESSION, omp: SESSION_B };
const EXPECTED = [
  { client: "claude", options: {}, decision: "ask" },
  { client: "codex", options: {}, decision: "deny" },
  { client: "omp", options: { hasUi: true }, decision: "ask" },
  { client: "omp", options: { hasUi: false }, decision: "deny" },
];
const RULE = "worktree-removal";

function answer(world, client, command, { hasUi = true } = {}) {
  const { env } = world;
  const payload = {
    session_id: HOLDERS[client].id,
    cwd: world.main,
    permission_mode: client === "codex" ? "bypassPermissions" : "default",
    hook_event_name: "PreToolUse",
    tool_name: client === "omp" ? "bash" : "Bash",
    tool_input: { command },
    tool_use_id: "call-1",
    ...(client === "omp" ? { has_ui: hasUi } : {}),
  };
  const ports = { account: world.account ?? env.home, home: env.home, exec: env.exec, now: () => env.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs", masker };
  return runHook({ client, event: "PreToolUse", payload, env: {}, ports });
}

async function visibleWorld(t) {
  const env = fenceEnv(t);
  const account = join(dirname(env.home), "account");
  mkdirSync(dirname(sentinelPath(account)), { recursive: true });
  writeFileSync(sentinelPath(account), `${env.home}\n`);
  const root = join(dirname(env.home), "visible", "worktrees");
  mkdirSync(root, { recursive: true });
  writeFileSync(join(env.home, "config.json"), JSON.stringify({ v: 2, scope: "global", set: { "worktrees.root": realpathSync(root) } }));
  const worktree = realpathSync(await env.lease(SESSION_A, "ABC-1", "feat/x"));
  const base = { home: env.home, scope: "repo", identity: WORLD_IDENTITY, atomic: sharedAtomicOf(), registry: loadRegistry(join(ASSETS_DIR, "registry")) };
  await setKey({ ...base, key: "active", value: true });
  for (const [lock, value] of Object.entries(allLocks("scoped"))) await setKey({ ...base, key: `permissions.${lock}`, value });
  await seedDriftState(env.home);
  return { env, account, worktree, main: realpathSync(env.repo), root: realpathSync(root) };
}

const foldersAbove = (world) => {
  const repo = dirname(world.worktree);
  const owner = dirname(repo);
  const host = dirname(owner);
  return { repo, owner, host, root: dirname(host) };
};

async function assertLeaseVerdict(world, command, label = command) {
  for (const { client, options, decision } of EXPECTED) {
    const got = await answer(world, client, command, options);
    assert.equal(got.d, decision, `${client} ${JSON.stringify(options)}: ${label}`);
    assert.ok(String(got.r).startsWith(RULE), `${client}: ${label}: ${got.r}`);
  }
}

async function assertPasses(world, command) {
  for (const { client, options } of EXPECTED) {
    const got = await answer(world, client, command, options);
    assert.equal(got.d, "allow", `${client} ${JSON.stringify(options)}: ${command}: ${got.r}`);
  }
}

test("R3-WT-2: rm, rmdir, mv and find -delete of the repo, owner or host folder above a lease get the verdict of the lease, on all three clients", async (t) => {
  const world = await hookWorld(t);
  const above = foldersAbove(world);
  await assertLeaseVerdict(world, `rm -rf ${world.worktree}`);
  for (const folder of [above.repo, above.owner, above.host, above.root]) {
    for (const verb of [`rm -rf ${folder}`, `rm -r ${folder}`, `rmdir ${folder}`, `mv ${folder} /elsewhere`, `mv -t /elsewhere ${folder}`, `find ${folder} -delete`]) {
      await assertLeaseVerdict(world, verb);
    }
  }
});

test("R3-WT-2: the verdict of a folder above a lease is the verdict of the lease, decision for decision", async (t) => {
  const world = await hookWorld(t);
  const { repo, owner, host } = foldersAbove(world);
  for (const { client, options } of EXPECTED) {
    const lease = await answer(world, client, `rm -rf ${world.worktree}`, options);
    for (const folder of [repo, owner, host]) {
      const got = await answer(world, client, `rm -rf ${folder}`, options);
      assert.equal(got.d, lease.d, `${client} ${folder}`);
      assert.equal(String(got.r).split(":")[0], String(lease.r).split(":")[0], `${client} ${folder}`);
    }
  }
});

test("R3-WT-2: a trailing slash, a dot, a dot dot, a symlink and another letter case spell the same folder above a lease", async (t) => {
  const world = await hookWorld(t);
  const { repo, owner, host } = foldersAbove(world);
  const link = join(world.env.base, "via-link");
  symlinkSync(repo, link);
  const spellings = [
    `${repo}/`,
    `${repo}//`,
    `${repo}/.`,
    `${owner}/widgets/../widgets`,
    `${world.worktree}/..`,
    `${world.worktree}/../`,
    `${owner}/../acme`,
    link,
    `${link}/`,
    host.replace("github.com", "GitHub.COM"),
    `${owner.slice(0, -4)}ACME`,
  ];
  for (const spelling of spellings) await assertLeaseVerdict(world, `rm -rf ${spelling}`);
  await assertLeaseVerdict(world, `rm -rf ${link}/..`, "dot dot below a symlink");
});

test("R3-WT-2: a sibling folder, a place below a lease, a name that shares a prefix and a read of the folder above a lease pass", async (t) => {
  const world = await hookWorld(t);
  const { repo, owner, host } = foldersAbove(world);
  for (const command of [
    `rm -rf ${owner}/gadgets`,
    `rm -rf ${repo}-old`,
    `rm -rf ${host}x`,
    `rm -rf ${world.worktree}/node_modules`,
    `rmdir ${world.worktree}/sub`,
    `ls -la ${repo}`,
    `cp -r ${repo} /elsewhere`,
    `mv /elsewhere/new ${repo}`,
    `find ${owner} -name x`,
  ]) await assertPasses(world, command);
});

test("R3-WT-2: with a recorded root outside the home, the folders above a lease ask while the root keeps its own denial", async (t) => {
  const world = await visibleWorld(t);
  const { repo, owner, host, root } = foldersAbove(world);
  assert.equal(root, world.root);
  for (const folder of [repo, owner, host]) {
    await assertLeaseVerdict(world, `rm -rf ${folder}`);
    await assertLeaseVerdict(world, `mv ${folder} /elsewhere`);
  }
  for (const { client, options } of EXPECTED) {
    const got = await answer(world, client, `rm -rf ${root}`, options);
    assert.equal(got.d, "deny", client);
    assert.ok(String(got.r).startsWith("worktrees-root-removal"), `${client}: ${got.r}`);
  }
});

test("R3-WT-2: a folder above a lease passes when no session holds a lease below it", async (t) => {
  const world = await hookWorld(t);
  const { host } = foldersAbove(world);
  const stranger = join(dirname(host), "gitlab.example");
  mkdirSync(join(stranger, "acme", "tools"), { recursive: true });
  await assertPasses(world, `rm -rf ${stranger}`);
  await assertPasses(world, `rm -rf ${stranger}/acme`);
});
