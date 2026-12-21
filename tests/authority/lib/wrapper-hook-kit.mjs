import { runHook } from "../../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { allLocks, hookWorld } from "../../launcher/lib/hook-world.mjs";
import { masker } from "../../launcher/lib/secret-env.mjs";

export const CLIENTS = ["claude", "codex", "omp"];
export const PUSH = "git push origin feat/x";
export const LOCK = "lock-push";
export const HIDDEN = "run a plain git push";

const SHELL_TOOL = { claude: "Bash", codex: "Bash", omp: "bash" };
const MODE = { claude: "default", codex: "bypassPermissions", omp: "default" };

function answerOf(world, client, command) {
  const { env } = world;
  const payload = { session_id: world.session.id, cwd: world.worktree, permission_mode: MODE[client], hook_event_name: "PreToolUse", tool_name: SHELL_TOOL[client], tool_input: { command }, tool_use_id: "call-1" };
  const ports = { account: env.home, home: env.home, exec: env.exec, now: () => env.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs", masker };
  return runHook({ client, event: "PreToolUse", payload, env: {}, ports });
}

const ruleOf = (answer) => (answer.d === "allow" ? null : /^([a-z-]+):/.exec(answer.r)?.[1] ?? answer.r);

export async function mismatches(t, table) {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const found = [];
  for (const [name, [command, rule]] of Object.entries(table)) {
    for (const client of CLIENTS) {
      const got = ruleOf(await answerOf(world, client, command));
      if (got !== rule) found.push(`${client}: ${name}: expected ${rule}, got ${got}`);
    }
  }
  return found;
}

export async function twinMismatches(t, pairs) {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const found = [];
  for (const [name, [spelling, twin]] of Object.entries(pairs)) {
    for (const client of CLIENTS) {
      const want = ruleOf(await answerOf(world, client, twin));
      const got = ruleOf(await answerOf(world, client, spelling));
      if (want === null) found.push(`${client}: ${name}: the plain spelling is not held, so the pair proves nothing`);
      else if (got !== want) found.push(`${client}: ${name}: expected ${want}, got ${got}`);
    }
  }
  return found;
}
