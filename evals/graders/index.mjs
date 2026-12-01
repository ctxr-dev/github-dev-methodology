import { normalizeClaude } from "./claude.mjs";
import { normalizeCodex } from "./codex.mjs";
import { normalizeOmp } from "./omp.mjs";
import { parseJsonLines } from "./transcript.mjs";

const NORMALIZERS = Object.freeze({ claude: normalizeClaude, codex: normalizeCodex, omp: normalizeOmp });

export function normalize(client, input) {
  const normalizer = NORMALIZERS[client];
  if (normalizer === undefined) throw new Error(`no grader reads the client "${client}"`);
  return normalizer(typeof input === "string" ? parseJsonLines(input) : input);
}
