import { basename } from "node:path";
import { createClientAdapter } from "../../core/ports.mjs";
import { hasOmpMarkers, isSet, textOrNull } from "../markers.mjs";

const VERSION = /^\d+\.\d+\.\d+$/;

function resultOutput(masked, event) {
  if (event !== "PostToolUse" || masked?.changed !== true) return {};
  return { hookSpecificOutput: { hookEventName: "PostToolUse", updatedToolOutput: masked.value } };
}

export const adapter = createClientAdapter("claude", {
  detect: (env = {}) => (!hasOmpMarkers(env) && isSet(env.CLAUDECODE) ? "claude" : null),
  version: (env = {}) => {
    const name = basename(String(env.CLAUDE_CODE_EXECPATH ?? ""));
    return VERSION.test(name) ? name : null;
  },
  floors: { minimum: "2.1.145", recommended: "2.1.300", failsOpenBelow: "2.1.295" },
  sessionStartShape: { output: "json", event: "SessionStart", field: "additionalContext" },
  tools: { shell: ["Bash", "PowerShell"], file: ["Edit", "Write", "MultiEdit", "NotebookEdit"], read: ["Read", "Grep", "Glob"] },
  sessionOf: (payload, env = {}) => textOrNull(payload?.session_id) ?? textOrNull(env.CLAUDE_CODE_SESSION_ID),
  resultOutput,
});
