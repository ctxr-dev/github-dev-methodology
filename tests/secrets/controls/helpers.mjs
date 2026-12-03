import { cpSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createFsAtomic, loadSinks } from "../../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { addEntry, readBlockRecord } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { createMasker } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { loadRules } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { REQUIRED_SOURCES } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
export const SKILL = join(ROOT, "plugins", "calmer", "skills", "calmer");
export const SCRIPTS = join(SKILL, "scripts");
export const SECRETS_SRC = join(SCRIPTS, "core", "secrets");
export const DATA_DIR = join(SKILL, "assets", "data", "secrets");
export const SINKS_DIR = join(SKILL, "assets", "sinks");
export const DAY = 86_400_000;
export const NOW = Date.parse("2026-12-01T10:00:00.000Z");

export const tempDir = (label = "sc") => mkdtempSync(join(tmpdir(), `calmer-${label}-`));
export const fixedRandom = (byte) => (count) => Buffer.alloc(count, byte);

export function newEnv() {
  const home = tempDir("home");
  const masker = createMasker({ dataDir: DATA_DIR, env: {}, requireManifest: false, minRules: 0 });
  const atomic = createFsAtomic({ sinks: loadSinks(SINKS_DIR), masker });
  return { home, atomic, masker };
}

export function dataDirWith({ ageDays = 10, patch = {}, now = NOW, onlyShard = null } = {}) {
  const dir = tempDir("data");
  cpSync(DATA_DIR, dir, { recursive: true });
  if (onlyShard !== null) for (const name of readdirSync(join(dir, "shards"))) if (name !== onlyShard) rmSync(join(dir, "shards", name));
  const loaded = loadRules({ dir, requireManifest: false, minRules: 0 });
  const manifest = {
    v: 2,
    generatedAt: new Date(now - ageDays * DAY).toISOString(),
    ruleCount: loaded.ruleCount,
    datasetSha256: loaded.digest,
    requiredSources: [...REQUIRED_SOURCES],
    sources: REQUIRED_SOURCES.map((name) => ({ name, spdx: "MIT", ref: "a".repeat(40), retrievedAt: new Date(now).toISOString(), rules: 1, sha256: "b".repeat(64) })),
    ...patch,
  };
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest));
  return dir;
}

const MAX_ENTRIES = 12;

export async function allowUntilClear({ home, atomic }, nextDeniedId, days) {
  for (let round = 0; round < MAX_ENTRIES; round += 1) {
    const id = await nextDeniedId();
    if (id === null) return;
    await addEntry({ home, atomic, record: readBlockRecord({ home, atomic, id }), days, now: NOW });
  }
}
