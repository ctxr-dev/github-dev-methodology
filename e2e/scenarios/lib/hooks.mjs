import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const HOOK_MAIN = fileURLToPath(new URL("./hook-main.mjs", import.meta.url));
const EVENTS = Object.freeze({ pre: "PreToolUse", session: "SessionStart" });

function answerOf(world, { client, event, cwd, command = "", sessionId = "sess-A" }) {
  const payload = JSON.stringify({ hook_event_name: EVENTS[event], tool_name: "Bash", tool_input: { command }, cwd, session_id: sessionId });
  const result = world.run(process.execPath, [HOOK_MAIN, world.product.scripts, client, EVENTS[event]], { cwd, input: payload });
  assert.equal(result.status, 0, `the hook exited ${result.status}\n${result.stderr}`);
  return JSON.parse(result.stdout);
}

export const judged = (world, { client, command, cwd }) => answerOf(world, { client, event: "pre", command, cwd });

export function sessionContext(world, { client = "claude", cwd }) {
  return answerOf(world, { client, event: "session", cwd }).out.hookSpecificOutput?.additionalContext ?? "";
}
