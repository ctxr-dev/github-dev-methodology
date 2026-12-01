import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createMasker } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { loadRules } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { tmpDir } from "../../seams/lib/tmp.mjs";
import { SMALL, baseRule, writeDataset } from "./helpers.mjs";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
export const DATA_DIR = join(ROOT, "plugins", "calmer", "skills", "calmer", "assets", "data", "secrets");
export const EMPTY_ENV = Object.freeze({});
export const ALPHABET = "SEEDa1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8s9T0u1V2w3X4y5Z6";

export const body = (length, from = 0) => Array.from({ length }, (_, index) => ALPHABET[(from + index) % ALPHABET.length]).join("");
export const githubToken = (from = 0) => `ghp_${body(36, from)}`;

export function v0Masker(t, options = {}) {
  const masker = createMasker({ dataDir: DATA_DIR, env: EMPTY_ENV, ...SMALL, ...options });
  t.after(() => masker.close());
  return masker;
}

export function syntheticMasker(t, rules, { manifest = true, ...options } = {}) {
  const dir = writeDataset(tmpDir(t, "masker-"), { shards: { "1-01.jsonl": rules } });
  if (manifest) {
    const { digest, ruleCount } = loadRules({ dir, ...SMALL });
    writeDataset(dir, { shards: {}, prefixes: undefined, manifest: { datasetSha256: digest, ruleCount } });
  }
  const masker = createMasker({ dataDir: dir, env: EMPTY_ENV, ...SMALL, requireManifest: manifest, ...options });
  t.after(() => masker.close());
  return { masker, dir };
}

export const tokenRule = (n = 0, overrides = {}) =>
  baseRule({ id: `t/rule-${n}`, regex: `\\btkn_[a-z0-9]{12}\\b`, ...overrides });
