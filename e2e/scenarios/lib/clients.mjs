import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const OMP_HOST = fileURLToPath(new URL("./omp-host.mjs", import.meta.url));

export const CLIENTS = Object.freeze(["claude", "codex", "omp"]);
export const TERMINAL = /run the same command yourself in a terminal/i;

export const WIRING = Object.freeze({ claude: { file: "hooks.json", root: "CLAUDE_PLUGIN_ROOT" }, codex: { file: "codex-hooks.json", root: "PLUGIN_ROOT" } });

const PAYLOADS = Object.freeze({
  claude: ({ cwd }) => ({ session_id: "e2e-claude", transcript_path: "/tmp/e2e-none.jsonl", cwd, permission_mode: "default", hook_event_name: "PreToolUse", tool_use_id: "toolu_e2e" }),
  codex: ({ cwd }) => ({ session_id: "e2e-codex", turn_id: "turn-1", transcript_path: null, cwd, hook_event_name: "PreToolUse", model: "e2e", tool_use_id: "call_e2e" }),
});

function shippedCommand(world, client, event, matched) {
  const { file } = WIRING[client];
  const group = JSON.parse(readFileSync(join(world.product.plugin, "hooks", file), "utf8")).hooks[event][0];
  assert.ok(new RegExp(group.matcher).test(matched), `the ${client} ${event} matcher ${group.matcher} does not match ${matched}`);
  return group.hooks[0].command;
}

export const shippedHook = (world, client) => shippedCommand(world, client, "PreToolUse", "Bash");
export const shippedSessionHook = (world, client) => shippedCommand(world, client, "SessionStart", "startup");

function decisionOf(client, result) {
  assert.equal(result.status, 0, `the ${client} hook exited ${result.status}\nstdout: ${result.stdout}\nstderr: ${result.stderr}`);
  if (result.stdout.trim() === "") return { decision: "allow", reason: null };
  const out = JSON.parse(result.stdout).hookSpecificOutput;
  assert.equal(out.hookEventName, "PreToolUse");
  return { decision: out.permissionDecision, reason: out.permissionDecisionReason };
}

function judgeShipped(world, client, { calls, cwd }) {
  const hook = shippedHook(world, client);
  return calls.map((call) => {
    const payload = { ...PAYLOADS[client]({ cwd }), tool_name: call.tool, tool_input: call.input };
    const result = world.run("sh", ["-c", hook], { cwd, input: JSON.stringify(payload), extra: { [WIRING[client].root]: world.product.plugin } });
    return { call, ...decisionOf(client, result), asked: [] };
  });
}

function judgeOmp(world, { calls, cwd, hasUI, confirm }) {
  const result = world.run(process.execPath, [OMP_HOST, world.product.plugin], { cwd, input: JSON.stringify({ calls, hasUI, confirm }) });
  assert.equal(result.status, 0, `the OMP host exited ${result.status}\nstdout: ${result.stdout}\nstderr: ${result.stderr}`);
  return JSON.parse(result.stdout).map((answer, index) => {
    const base = { call: calls[index], asked: answer.asked };
    if (answer.asked.length > 0) return { ...base, decision: "ask", reason: answer.asked[0].text, proceeded: !answer.blocked, declined: answer.reason };
    return answer.blocked ? { ...base, decision: "deny", reason: answer.reason } : { ...base, decision: "allow", reason: null };
  });
}

export function judgeCalls(world, client, { calls, cwd, hasUI = true, confirm = false }) {
  return client === "omp" ? judgeOmp(world, { calls, cwd, hasUI, confirm }) : judgeShipped(world, client, { calls, cwd });
}

export function judge(world, client, { commands, cwd, hasUI = true, confirm = false }) {
  const tool = client === "omp" ? "bash" : "Bash";
  const calls = commands.map((command) => ({ tool, input: { command } }));
  return judgeCalls(world, client, { calls, cwd, hasUI, confirm }).map(({ call, ...answer }, index) => ({ command: commands[index], ...answer }));
}
