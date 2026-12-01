import { readFileSync } from "node:fs";
import { join } from "node:path";

const RECORDED = (client) => JSON.parse(readFileSync(new URL(`../../../tests/fixtures/live/clients/${client}-hooks.json`, import.meta.url), "utf8"));

const claudeHead = (note) => {
  const match = /sits after ([a-z_, ]+?) and ([a-z_]+)\./.exec(note);
  return [...match[1].split(", "), match[2]];
};

export const recordedKeys = () => ({
  claude: [...claudeHead(RECORDED("claude").results.toolNameOffset.note), "tool_name", "tool_input", "tool_use_id"],
  codex: RECORDED("codex").results.payload.keysByEvent.PreToolUse,
  omp: RECORDED("omp").results.payload.eventKeys.filter((key) => !key.includes(" ")),
  claudeSessionStart: RECORDED("claude").results.sessionAndProcess.sessionStartPayloadKeys,
  codexSessionStart: RECORDED("codex").results.payload.keysByEvent.SessionStart,
});

export function claudePayload({ command, cwd, session, callId }) {
  return { session_id: session, transcript_path: join(cwd, ".claude", `${callId}.jsonl`), cwd, permission_mode: "default", effort: "medium", hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command }, tool_use_id: callId };
}

export function codexPayload({ command, cwd, session, callId }) {
  return { session_id: session, turn_id: `turn-${callId}`, transcript_path: join(cwd, ".codex", `${callId}.jsonl`), cwd, hook_event_name: "PreToolUse", model: "gpt-5", permission_mode: "bypassPermissions", tool_name: "Bash", tool_input: { command }, tool_use_id: callId };
}

export const ompEvent = ({ command, callId }) => ({ type: "tool_call", toolName: "bash", toolCallId: callId, input: { command } });

export function claudeSessionStart({ cwd, session }) {
  return { session_id: session, transcript_path: join(cwd, ".claude", "session-start.jsonl"), cwd, hook_event_name: "SessionStart", source: "startup" };
}

export function codexSessionStart({ cwd, session }) {
  return { session_id: session, transcript_path: join(cwd, ".codex", "session-start.jsonl"), cwd, hook_event_name: "SessionStart", model: "gpt-5", permission_mode: "bypassPermissions", source: "startup" };
}
