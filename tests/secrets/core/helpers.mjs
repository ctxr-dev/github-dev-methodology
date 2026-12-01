import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadRules } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { tmpDir } from "../../seams/lib/tmp.mjs";

export const SMALL = Object.freeze({ minRules: 1, requireManifest: false });
export const PREFIXES = Object.freeze({ v: 1, prefixes: { "tkn_": "exact", "var_": "none" } });
export const FLIP_AT = 23;

export const baseRule = (overrides = {}) => ({
  id: "test/token",
  source: "test",
  tier: 1,
  literals: ["tkn_"],
  regex: "\\btkn_[a-z0-9]{12}\\b",
  flags: "",
  examples: [["tkn_", "a1b2c3d4e5f6"]],
  prefix: "tkn_",
  ...overrides,
});

export function writeDataset(root, { shards = {}, prefixes = PREFIXES, manifest } = {}) {
  mkdirSync(join(root, "shards"), { recursive: true });
  for (const [name, rules] of Object.entries(shards)) {
    const lines = rules.map((rule) => (typeof rule === "string" ? rule : JSON.stringify(rule)));
    writeFileSync(join(root, "shards", name), `${lines.join("\n")}\n`);
  }
  if (prefixes !== null) writeFileSync(join(root, "prefixes.json"), typeof prefixes === "string" ? prefixes : JSON.stringify(prefixes));
  if (manifest !== undefined) writeFileSync(join(root, "manifest.json"), JSON.stringify(manifest));
  return root;
}

export function syntheticDataset(t) {
  const root = writeDataset(tmpDir(t, "dataset-"), {
    shards: { "1-01.jsonl": [baseRule({ id: "t/a" }), baseRule({ id: "t/b" })], "1-02.jsonl": [baseRule({ id: "t/c" })] },
  });
  const { digest, ruleCount } = loadRules({ dir: root, ...SMALL });
  writeFileSync(join(root, "manifest.json"), JSON.stringify({ datasetSha256: digest, ruleCount }));
  return root;
}

export const readShard = (dir, name = "1-01.jsonl") => readFileSync(join(dir, "shards", name));

export function flipByte(dir, name = "1-01.jsonl", at = FLIP_AT) {
  const bytes = Buffer.from(readShard(dir, name));
  bytes[at] = bytes[at] ^ 0x01;
  writeFileSync(join(dir, "shards", name), bytes);
}
