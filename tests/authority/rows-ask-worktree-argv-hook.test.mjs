import assert from "node:assert/strict";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { SESSION_A, SESSION_B } from "../launcher/lib/fence-env.mjs";
import { CODEX_SESSION, hookWorld } from "../launcher/lib/hook-world.mjs";
import { masker } from "../launcher/lib/secret-env.mjs";
import { FIND_EXEC, FIND_EXEC_CONTROLS, RM_CONTROLS, RM_PREFIX, RSYNC_CONTROLS, RSYNC_TRAILING_VALUE, RSYNC_UNKNOWN_OPTION } from "./fence-cases.mjs";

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
  const ports = { account: env.home, home: env.home, exec: env.exec, now: () => env.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs", masker };
  return runHook({ client, event: "PreToolUse", payload, env: {}, ports });
}

const pathsOf = (world) => ({
  root: world.worktree,
  empty: join(world.env.base, "empty"),
  other: join(dirname(world.worktree), "other"),
  elsewhere: join(world.env.base, "out"),
  parent: dirname(world.worktree),
  leaf: basename(world.worktree),
});

async function assertAsks(world, command) {
  for (const { client, options, decision } of EXPECTED) {
    const got = await answer(world, client, command, options);
    assert.equal(got.d, decision, `${client} ${JSON.stringify(options)}: ${command}`);
    assert.ok(String(got.r).startsWith(RULE), `${client}: ${command}: ${got.r}`);
  }
}

async function assertPasses(world, command) {
  for (const { client, options } of EXPECTED) {
    const got = await answer(world, client, command, options);
    assert.equal(got.d, "allow", `${client} ${JSON.stringify(options)}: ${command}: ${got.r}`);
  }
}

test("R5-WT-2: rsync with a delete option and a valued option after the destination gets the verdict of the lease on all three clients", async (t) => {
  const world = await hookWorld(t);
  const paths = pathsOf(world);
  for (const { command } of [...RSYNC_TRAILING_VALUE, ...RSYNC_UNKNOWN_OPTION]) await assertAsks(world, command(paths));
});

test("R5-WT-2: rsync whose destination is not a lease, whose value names a lease or that has no delete option passes on all three clients", async (t) => {
  const world = await hookWorld(t);
  const paths = pathsOf(world);
  for (const { command } of RSYNC_CONTROLS) await assertPasses(world, command(paths));
});

test("R5-WT-3: rm with a long recursive option spelled by a prefix, an ambiguous prefix or an unknown option gets the verdict of the lease on all three clients", async (t) => {
  const world = await hookWorld(t);
  const paths = pathsOf(world);
  for (const { command } of RM_PREFIX) await assertAsks(world, command(paths));
  for (const { command } of RM_CONTROLS) await assertPasses(world, command(paths));
});

test("R5-WT-4: find with an exec action of a removing program gets the verdict of the lease on all three clients", async (t) => {
  const world = await hookWorld(t);
  const paths = pathsOf(world);
  for (const { command } of FIND_EXEC) await assertAsks(world, command(paths));
  for (const { command } of FIND_EXEC_CONTROLS) await assertPasses(world, command(paths));
});
