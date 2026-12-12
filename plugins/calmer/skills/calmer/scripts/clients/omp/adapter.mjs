import { createClientAdapter } from "../../core/ports.mjs";
import { hasOmpMarkers, textOrNull } from "../markers.mjs";

function resultOutput(masked) {
  if (masked?.changed !== true) return {};
  const { content, details, isError } = masked.value;
  return { content, details, isError };
}

export const adapter = createClientAdapter("omp", {
  detect: (env = {}) => (hasOmpMarkers(env) ? "omp" : null),
  version: () => null,
  floors: { minimum: "18.14.1" },
  sessionStartShape: { output: "extension", event: "session_start", field: "additionalContext" },
  tools: { shell: ["bash", "eval", "github", "gitlab", "debug"], file: ["edit", "write"], read: ["read", "grep", "glob"] },
  sessionOf: (payload, env = {}) => textOrNull(payload?.session_id) ?? textOrNull(env.PI_SESSION_ID),
  resultOutput,
});
