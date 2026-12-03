import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildShards } from "./dataset.mjs";

export const SELF_HIT = "its own text is matched by the shipped rules";
export const MAX_ROUNDS = 6;

export function writeCandidate(dir, shards, registry) {
  mkdirSync(join(dir, "shards"));
  for (const [name, text] of Object.entries(shards)) writeFileSync(join(dir, "shards", name), text);
  writeFileSync(join(dir, "prefixes.json"), `${JSON.stringify({ v: 1, prefixes: registry })}\n`);
}

async function offendersOf(rules, { registry, minRules, selfHits }) {
  const dir = mkdtempSync(join(tmpdir(), "calmer-refresh-"));
  try {
    writeCandidate(dir, buildShards(rules), registry);
    return new Set(await selfHits({ dir, minRules }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function scrubRules(rules, options) {
  let kept = rules;
  const dropped = [];
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const offenders = await offendersOf(kept, options);
    if (offenders.size === 0) return { kept, dropped, clean: true };
    for (const rule of kept) if (offenders.has(rule.id)) dropped.push({ source: rule.source, id: rule.id });
    kept = kept.filter((rule) => !offenders.has(rule.id));
  }
  return { kept, dropped, clean: (await offendersOf(kept, options)).size === 0 };
}
