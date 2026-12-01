import { createClientAdapter } from "../../core/ports.mjs";
import { hasOmpMarkers, isSet, textOrNull } from "../markers.mjs";

export const adapter = createClientAdapter("codex", {
  detect: (env = {}, payload = null) => {
    if (hasOmpMarkers(env)) return null;
    return isSet(env.CODEX_THREAD_ID) || isSet(env.CODEX_SESSION_ID) || isSet(payload?.turn_id) ? "codex" : null;
  },
  version: () => null,
  floors: { minimum: "0.148" },
  sessionStartShape: { output: "json", event: "SessionStart", field: "additionalContext" },
  tools: { shell: ["Bash"], file: ["apply_patch"], read: [] },
  sessionOf: (payload) => textOrNull(payload?.session_id),
  resultOutput: () => ({}),
});
