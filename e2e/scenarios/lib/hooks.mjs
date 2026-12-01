import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const HOOK_MAIN = fileURLToPath(new URL("./hook-main.mjs", import.meta.url));
const NAMES = Object.freeze({ pre: "PreToolUse", session: "SessionStart" });

const payloadOf = ({ event, command, cwd, sessionId }) => JSON.stringify({ hook_event_name: NAMES[event], tool_name: "Bash", tool_input: { command }, cwd, session_id: sessionId });

export function throughLauncher(world, { client, event, cwd, command = "", sessionId = "sess-A" }) {
  const result = world.run("sh", [world.product.launcher, "--client", client, "--event", event], { cwd, input: payloadOf({ event, command, cwd, sessionId }) });
  assert.equal(result.status, 0, `the launcher exited ${result.status}\n${result.stderr}`);
  return result.stdout === "" ? {} : JSON.parse(result.stdout);
}

export function sessionContext(world, { client = "claude", cwd }) {
  return throughLauncher(world, { client, event: "session", cwd }).hookSpecificOutput?.additionalContext ?? "";
}

export function judged(world, { client, command, cwd, sessionId = "sess-A" }) {
  const result = world.run(process.execPath, [HOOK_MAIN, world.product.scripts, client, "PreToolUse"], { cwd, input: payloadOf({ event: "pre", command, cwd, sessionId }) });
  assert.equal(result.status, 0, `the hook exited ${result.status}\n${result.stderr}`);
  return JSON.parse(result.stdout);
}
