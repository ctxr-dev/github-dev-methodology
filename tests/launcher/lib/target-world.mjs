import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { runHook } from "../../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { sharedAtomicOf } from "../../../plugins/calmer/skills/calmer/scripts/clients/probe.mjs";
import { ASSETS_DIR } from "../../../plugins/calmer/skills/calmer/scripts/core/config/context.mjs";
import { setKey } from "../../../plugins/calmer/skills/calmer/scripts/core/config/layers.mjs";
import { loadRegistry } from "../../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { tmpDir } from "../../seams/lib/tmp.mjs";
import { git } from "../../worktrees/lib/env.mjs";
import { CLIENTS, WORLD_IDENTITY, allLocks, hookWorld } from "./hook-world.mjs";
import { masker } from "./secret-env.mjs";

export { allLocks };

const OMP_SESSION_ID = "sess-O";

export const CALLERS = Object.freeze([
  Object.freeze({ client: "claude", tool: "Bash", mode: "default", sessionId: CLIENTS[0].session.id }),
  Object.freeze({ client: "codex", tool: "Bash", mode: "bypassPermissions", sessionId: CLIENTS[1].session.id }),
  Object.freeze({ client: "omp", tool: "bash", mode: "default", sessionId: OMP_SESSION_ID }),
]);

const registryOf = () => loadRegistry(join(ASSETS_DIR, "registry"));

function siblingIdentity(name) {
  const [host, owner, repo] = name.split("/");
  return repo === undefined ? { host: "github.com", owner: "acme", repo: name } : { host, owner, repo };
}

export async function targetWorld(t, { permissions = allLocks("never"), globals = {}, siblings = {} } = {}) {
  const world = await hookWorld(t, { permissions });
  const root = tmpDir(t, "target-");
  const other = join(root, "other");
  mkdirSync(other, { recursive: true });
  git(other, "init", "-q", "-b", "trunk");
  git(other, "remote", "add", "origin", "https://github.com/someone/else.git");
  const plain = join(root, "plain");
  mkdirSync(plain, { recursive: true });
  const registry = registryOf();
  const base = { home: world.env.home, atomic: sharedAtomicOf(), registry };
  for (const [lock, value] of Object.entries(globals)) await setKey({ ...base, scope: "global", identity: WORLD_IDENTITY, key: `permissions.${lock}`, value });
  for (const [name, locks] of Object.entries(siblings)) {
    const identity = siblingIdentity(name);
    await setKey({ ...base, scope: "repo", identity, key: "active", value: true });
    for (const [lock, value] of Object.entries(locks)) await setKey({ ...base, scope: "repo", identity, key: `permissions.${lock}`, value });
  }
  return { ...world, other, plain };
}

export function judgeFrom(world, caller, command, cwd, ports = {}) {
  const { env } = world;
  const base = { account: env.home, home: env.home, exec: env.exec, now: () => env.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs", masker };
  const payload = { session_id: caller.sessionId, cwd, permission_mode: caller.mode, hook_event_name: "PreToolUse", tool_name: caller.tool, tool_input: { command }, tool_use_id: "call-1" };
  return runHook({ client: caller.client, event: "PreToolUse", payload, env: {}, ports: { ...base, ...ports } });
}
