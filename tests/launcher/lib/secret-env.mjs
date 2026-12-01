import { createMasker } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { execFor } from "../../secrets/controls/gitfix.mjs";
import { DATA_DIR, tempDir } from "../../secrets/controls/helpers.mjs";

export const masker = createMasker({ dataDir: DATA_DIR, env: {}, requireManifest: false, minRules: 0 });

const CONTEXTUAL_HIT = { rule: "generic-password", label: "password", tier: 2, start: 0, end: 4, line: 1, length: 12 };
export const contextualMasker = { status: async () => ({ mode: "full" }), scan: async (text) => ({ hits: String(text).includes("hunter2") ? [CONTEXTUAL_HIT] : [], complete: true }), mask: async (text) => text };

export function hookEnv(over = {}) {
  const home = tempDir("hook-home");
  const cwd = tempDir("hook-cwd");
  const ports = { home, exec: execFor(home), masker, env: {}, now: Date.now, ...over };
  const call = (extra = {}) => ({ tool: "Bash", kind: "shell", text: null, paths: [], name: null, fields: null, cwd, sessionId: "s1", mode: null, hasUI: null, ...extra });
  return { home, cwd, ports, call };
}
