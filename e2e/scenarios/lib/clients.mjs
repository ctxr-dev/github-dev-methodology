import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const OMP_HOST = fileURLToPath(new URL("./omp-host.mjs", import.meta.url));

export const CLIENTS = Object.freeze(["claude", "codex", "omp"]);
export const TERMINAL = /run the same command yourself in a terminal/i;

const WIRING = Object.freeze({ claude: { file: "hooks.json", root: "CLAUDE_PLUGIN_ROOT" }, codex: { file: "codex-hooks.json", root: "PLUGIN_ROOT" } });

const PAYLOADS = Object.freeze({
  claude: ({ command, cwd }) => ({ session_id: "e2e-claude", transcript_path: "/tmp/e2e-none.jsonl", cwd, permission_mode: "default", hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command }, tool_use_id: "toolu_e2e" }),
  codex: ({ command, cwd }) => ({ session_id: "e2e-codex", turn_id: "turn-1", transcript_path: null, cwd, hook_event_name: "PreToolUse", model: "e2e", tool_name: "Bash", tool_input: { command }, tool_use_id: "call_e2e" }),
});

function shippedHook(world, client) {
  const { file } = WIRING[client];
  const group = JSON.parse(readFileSync(join(world.product.plugin, "hooks", file), "utf8")).hooks.PreToolUse[0];
  assert.ok(new RegExp(group.matcher).test("Bash"), `the ${client} PreToolUse matcher ${group.matcher} does not match the Bash tool`);
  return group.hooks[0].command;
}

function decisionOf(client, result) {
  assert.equal(result.status, 0, `the ${client} hook exited ${result.status}\nstdout: ${result.stdout}\nstderr: ${result.stderr}`);
  if (result.stdout.trim() === "") return { decision: "allow", reason: null };
  const out = JSON.parse(result.stdout).hookSpecificOutput;
  assert.equal(out.hookEventName, "PreToolUse");
  return { decision: out.permissionDecision, reason: out.permissionDecisionReason };
}

function judgeShipped(world, client, { commands, cwd }) {
  const hook = shippedHook(world, client);
  return commands.map((command) => {
    const payload = PAYLOADS[client]({ command, cwd });
    const result = world.run("sh", ["-c", hook], { cwd, input: JSON.stringify(payload), extra: { [WIRING[client].root]: world.product.plugin } });
    return { command, ...decisionOf(client, result), asked: [] };
  });
}

function judgeOmp(world, { commands, cwd, hasUI, confirm }) {
  const calls = commands.map((command) => ({ tool: "bash", input: { command } }));
  const result = world.run(process.execPath, [OMP_HOST, world.product.plugin], { cwd, input: JSON.stringify({ calls, hasUI, confirm }) });
  assert.equal(result.status, 0, `the OMP host exited ${result.status}\nstdout: ${result.stdout}\nstderr: ${result.stderr}`);
  return JSON.parse(result.stdout).map((answer, index) => {
    const base = { command: commands[index], asked: answer.asked };
    if (answer.asked.length > 0) return { ...base, decision: "ask", reason: answer.asked[0].text, proceeded: !answer.blocked, declined: answer.reason };
    return answer.blocked ? { ...base, decision: "deny", reason: answer.reason } : { ...base, decision: "allow", reason: null };
  });
}

export function judge(world, client, { commands, cwd, hasUI = true, confirm = false }) {
  return client === "omp" ? judgeOmp(world, { commands, cwd, hasUI, confirm }) : judgeShipped(world, client, { commands, cwd });
}
