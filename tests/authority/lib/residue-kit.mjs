import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { runHook } from "../../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { allLocks, hookWorld } from "../../launcher/lib/hook-world.mjs";
import { masker } from "../../launcher/lib/secret-env.mjs";

export const CLIENTS = ["claude", "codex", "omp"];
export const PUSH = "git push origin feat/x";
export const LOCK = "lock-push";
export const CARRIER = "unresolved-carrier";
export const HIDDEN = "run a plain git push";
export const GROUPED = "one-simple-command";
export const CARRIED = `p='$(${PUSH})'`;
export const PUSH_TEXT = `x='$(${PUSH})'`;
export const UNRESOLVED_WRITE = "write-argument-unresolved";

const SHELL_TOOL = { claude: "Bash", codex: "Bash", omp: "bash" };
const MODE = { claude: "default", codex: "bypassPermissions", omp: "default" };
const ASKED = { claude: "ask", codex: "deny", omp: "deny" };
const ASK_RULES = new Set([CARRIER, "variable-command", UNRESOLVED_WRITE]);

export function answerOf(world, client, command) {
  const { env } = world;
  const payload = { session_id: world.session.id, cwd: world.worktree, permission_mode: MODE[client], hook_event_name: "PreToolUse", tool_name: SHELL_TOOL[client], tool_input: { command }, tool_use_id: "call-1" };
  const ports = { account: env.home, home: env.home, exec: env.exec, now: () => env.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs", masker };
  return runHook({ client, event: "PreToolUse", payload, env: {}, ports });
}

const ruleOf = (answer) => (answer.d === "allow" ? null : /^([a-z-]+):/.exec(answer.r)?.[1] ?? answer.r);
const decisionOf = (client, rule) => (rule === null ? "allow" : ASK_RULES.has(rule) ? ASKED[client] : "deny");

export async function mismatches(t, table, lock = "never", seed = {}) {
  const world = await hookWorld(t, { permissions: allLocks(lock) });
  for (const [name, body] of Object.entries(seed)) writeFileSync(join(world.worktree, name), body);
  const found = [];
  for (const [name, [command, rule]] of Object.entries(table)) {
    for (const client of CLIENTS) {
      const answer = await answerOf(world, client, command);
      const want = decisionOf(client, rule);
      if (ruleOf(answer) !== rule || answer.d !== want) found.push(`${client}: ${name}: expected ${want} ${rule}, got ${answer.d} ${ruleOf(answer)}`);
    }
  }
  return found;
}

export const withPreamble = (preamble, tails, rule, suffix) => Object.fromEntries(Object.entries(tails).map(([name, tail]) => [`${name}, ${suffix}`, [preamble === "" ? tail : `${preamble}; ${tail}`, rule]]));
export const carried = (tails) => withPreamble(CARRIED, tails, HIDDEN, "with a push in the variable");
export const unknown = (tails) => withPreamble("", tails, CARRIER, "with a variable from outside the call");
