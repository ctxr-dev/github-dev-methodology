import { adapter as claude } from "./claude/adapter.mjs";
import { adapter as codex } from "./codex/adapter.mjs";
import { adapter as omp } from "./omp/adapter.mjs";

export const ADAPTERS = Object.freeze({ claude, codex, omp });
export const DETECT_ORDER = Object.freeze(["omp", "claude", "codex"]);

export function detectClient(env = {}, payload = null) {
  for (const id of DETECT_ORDER) {
    const found = ADAPTERS[id].detect(env, payload);
    if (found !== null) return found;
  }
  return null;
}
