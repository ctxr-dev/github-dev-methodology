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
const SHARD_LINES = 250;
const jsonl = (rules) => `${rules.map((rule) => JSON.stringify(rule)).join("\n")}\n`;
const lineCount = (text) => text.split("\n").filter((line) => line.trim() !== "").length;

const filler = (number) => ({
  id: `e2e/filler-${String(number).padStart(4, "0")}`,
  source: "e2e",
  tier: 1,
  literals: [`flr${number}_`],
  regex: `\\bflr${number}_[a-z0-9]{16}\\b`,
  flags: "",
  examples: [[`flr${number}_`, "a1b2c3d4e5f6g7h8"]],
});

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

function writeShards(dir, rules) {
  for (let from = 0, number = 1; from < rules.length; from += SHARD_LINES, number += 1) {
    writeFileSync(join(dir, "shards", `1-${String(number).padStart(2, "0")}.jsonl`), jsonl(rules.slice(from, from + SHARD_LINES)));
  }
}

const SPOILS = Object.freeze({
  full: () => undefined,
  missing: (dir) => ["shards", "prefixes.json", "manifest.json"].forEach((name) => rmSync(join(dir, name), { recursive: true, force: true })),
  corrupt: (dir) => {
    const shard = join(dir, "shards", "1-02.jsonl");
    writeFileSync(shard, readFileSync(shard, "utf8").replace('"source":"e2e"', '"source":"e2f"'));
  },
});

export async function installDataset(world, { shape = "full", planted = true, ageDays = 2 } = {}) {
  const dir = join(world.product.assets, "data", "secrets");
  const load = (relative) => import(pathToFileURL(join(world.product.scripts, relative)).href);
  const { loadRules } = await load("core/secrets/rules-core.mjs");
  const { REQUIRED_SOURCES } = await load("core/secrets/status.mjs");
  const shipped = lineCount(readFileSync(join(dir, "shards", "v0.jsonl"), "utf8"));
  const added = FULL_SIZE + 1 - shipped;
  const rules = [...(planted ? [plantedRule()] : []), ...Array.from({ length: planted ? added - 1 : added }, (_, at) => filler(at + 1))];
  const prefixes = JSON.parse(readFileSync(join(dir, "prefixes.json"), "utf8"));
  writeShards(dir, rules);
  writeFileSync(join(dir, "prefixes.json"), JSON.stringify({ ...prefixes, prefixes: { ...prefixes.prefixes, clmr_: "exact" } }));
  const built = loadRules({ dir, minRules: 1, requireManifest: false });
  const generatedAt = new Date(Date.now() - ageDays * DAY_MS).toISOString();
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({ v: 2, generatedAt, ruleCount: built.ruleCount, datasetSha256: built.digest, requiredSources: [...REQUIRED_SOURCES], sources: REQUIRED_SOURCES.map((name) => ({ name })) }));
  const sound = loadRules({ dir });
  assert.deepEqual(sound.problems, [], "the world dataset must load without a problem before it is spoiled");
  assert.ok(sound.ruleCount >= FULL_SIZE, `the world dataset holds ${sound.ruleCount} rules, fewer than ${FULL_SIZE}`);
  SPOILS[shape](dir);
  return { dir, ruleCount: sound.ruleCount, shape };
}
