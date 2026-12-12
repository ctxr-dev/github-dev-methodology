import { realpathSync } from "node:fs";
import { join } from "node:path";
import { runHook } from "../../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { sharedAtomicOf } from "../../../plugins/calmer/skills/calmer/scripts/clients/probe.mjs";
import { ASSETS_DIR } from "../../../plugins/calmer/skills/calmer/scripts/core/config/context.mjs";
import { setKey } from "../../../plugins/calmer/skills/calmer/scripts/core/config/layers.mjs";
import { buildPreview, writePreview } from "../../../plugins/calmer/skills/calmer/scripts/core/preview.mjs";
import { loadRegistry } from "../../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { SESSION_A, SESSION_B, fenceEnv, sh } from "./fence-env.mjs";
import { masker } from "./secret-env.mjs";
import { seedDriftState } from "./scoped-home.mjs";

export { SESSION_A, SESSION_B, sh };

export const WORLD_IDENTITY = Object.freeze({ host: "github.com", owner: "acme", repo: "widgets" });
export const WORLD_REPO = "github.com/acme/widgets";
export const LOCKS = Object.freeze(["commit", "push", "pr", "merge", "auto_merge"]);
export const CODEX_SESSION = Object.freeze({ client: "codex", id: "sess-C", agentKind: "main", parentId: null });
export const CLIENTS = Object.freeze([
  Object.freeze({ client: "claude", session: SESSION_A, mode: "default" }),
  Object.freeze({ client: "codex", session: CODEX_SESSION, mode: "bypassPermissions" }),
]);

export const ASK_ANSWER = Object.freeze({ claude: "ask", codex: "deny" });

export const allLocks = (value) => Object.fromEntries(LOCKS.map((lock) => [lock, value]));

export async function hookWorld(t, { permissions = allLocks("scoped"), session = SESSION_A, key = "ABC-1", branch = "feat/x" } = {}) {
  const env = fenceEnv(t);
  const worktree = await env.lease(session, key, branch);
  const base = { home: env.home, scope: "repo", identity: WORLD_IDENTITY, atomic: sharedAtomicOf(), registry: loadRegistry(join(ASSETS_DIR, "registry")) };
  await setKey({ ...base, key: "active", value: true });
  for (const [lock, value] of Object.entries(permissions)) await setKey({ ...base, key: `permissions.${lock}`, value });
  await seedDriftState(env.home);
  return { env, session, worktree: realpathSync(worktree), main: realpathSync(env.repo) };
}

const modeOf = (client) => CLIENTS.find((entry) => entry.client === client)?.mode;

export function payloadOf(client, command, { cwd, session }) {
  return { session_id: session.id, cwd, permission_mode: modeOf(client), hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command }, tool_use_id: "call-1" };
}

const sessionFor = (client) => (CLIENTS.find((entry) => entry.client === client) ?? CLIENTS[0]).session;
const portsOf = ({ env }, ports) => ({ account: env.home, home: env.home, exec: env.exec, now: () => env.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs", masker, ...ports });

export const judgePayload = (world, client, payload, ports = {}) => runHook({ client, event: "PreToolUse", payload, env: {}, ports: portsOf(world, ports) });

export function judgeCall(world, client, { tool, input, extra = {} }, { cwd = world.worktree, session = sessionFor(client), ports = {} } = {}) {
  const payload = { ...payloadOf(client, "", { cwd, session }), tool_name: tool, tool_input: input, ...extra };
  return judgePayload(world, client, payload, ports);
}

export const judge = (world, client, command, options) => judgeCall(world, client, { tool: "Bash", input: { command } }, options);

export function countingExec(exec) {
  const calls = [];
  const counted = Object.freeze({ ...exec, run: (tool, args, options) => (calls.push({ tool, args, options }), exec.run(tool, args, options)) });
  return { exec: counted, calls };
}

export async function storePreview(world, { session = SESSION_A.id, repo = WORLD_REPO, kind = "cleanup", boundHome = world.env.home, extra = { branches: ["fix/1"] }, touches = [{ type: "path", ref: join(world.env.home, "worktrees", "github.com", "acme", "widgets", "fix", "1") }] } = {}) {
  const { env } = world;
  const preview = await buildPreview({ kind, touches, extra, repo, session, home: boundHome, now: env.clock.now, mask: (text) => text });
  await writePreview({ atomic: sharedAtomicOf(), home: env.home, preview });
  return preview;
}
