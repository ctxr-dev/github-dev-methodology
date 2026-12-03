import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const PLANTED_BODY = "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0";
export const PLANTED = `clmr_${PLANTED_BODY}`;
export const PLANTED_MASK = "clmr_****...(45)";
export const JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJlMmUtcGxhbnRlZCJ9.E2Eplanted0123456789abcdefghij";
export const FULL_SIZE = 1000;

const DAY_MS = 86_400_000;
const PLANTED_SHARD = "1-99.jsonl";

const plantedRule = () => ({
  id: "e2e/planted-token",
  source: "e2e",
  tier: 1,
  literals: ["clmr_"],
  regex: "\\bclmr_[A-Za-z0-9]{40}\\b",
  flags: "",
  examples: [["clmr_", PLANTED_BODY]],
  prefix: "clmr_",
});

const SPOILS = Object.freeze({
  full: () => undefined,
  missing: (dir) => ["shards", "prefixes.json", "manifest.json"].forEach((name) => rmSync(join(dir, name), { recursive: true, force: true })),
  corrupt: (dir) => {
    const shard = join(dir, "shards", "1-02.jsonl");
    writeFileSync(shard, readFileSync(shard, "utf8").replace(/"source":"([^"]*)"/, '"source":"$1x"'));
  },
});

function plantRule(dir) {
  const prefixesFile = join(dir, "prefixes.json");
  const prefixes = JSON.parse(readFileSync(prefixesFile, "utf8"));
  writeFileSync(join(dir, "shards", PLANTED_SHARD), `${JSON.stringify(plantedRule())}\n`);
  writeFileSync(prefixesFile, JSON.stringify({ ...prefixes, prefixes: { ...prefixes.prefixes, clmr_: "exact" } }));
}

export async function installDataset(world, { shape = "full", planted = true, ageDays = 2 } = {}) {
  const dir = join(world.product.assets, "data", "secrets");
  const load = (relative) => import(pathToFileURL(join(world.product.scripts, relative)).href);
  const { loadRules } = await load("core/secrets/rules-core.mjs");
  const { REQUIRED_SOURCES } = await load("core/secrets/status.mjs");
  if (planted) plantRule(dir);
  const built = loadRules({ dir, minRules: 1, requireManifest: false });
  const generatedAt = new Date(Date.now() - ageDays * DAY_MS).toISOString();
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({ v: 2, generatedAt, ruleCount: built.ruleCount, datasetSha256: built.digest, requiredSources: [...REQUIRED_SOURCES], sources: REQUIRED_SOURCES.map((name) => ({ name })) }));
  const sound = loadRules({ dir });
  assert.deepEqual(sound.problems, [], "the world dataset must load without a problem before it is spoiled");
  assert.ok(sound.ruleCount >= FULL_SIZE, `the world dataset holds ${sound.ruleCount} rules, fewer than ${FULL_SIZE}`);
  SPOILS[shape](dir);
  return { dir, ruleCount: sound.ruleCount, shape };
}
