import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ASSETS_DIR } from "../../../../plugins/calmer/skills/calmer/scripts/core/config/context.mjs";
import { createFsAtomic, loadSinks } from "../../../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { ALLOW_KIND, BLOCK_KIND, addEntry, allowPath, blockPath, ensureKey, writeBlockRecord } from "../../../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { PUSH_KIND, clearPushRecord, pushRecordPath, writePushRecord } from "../../../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs";

const NOW = Date.parse("2026-12-01T10:00:00.000Z");
const MANIFEST = "plugins/calmer/skills/calmer/assets/data/secrets/manifest.json";
const HIT = Object.freeze({ rule: "github-pat", repo: "acme/widgets", file: "src/config.mjs", preview: "ghp_****...(40)", value: "value-that-is-never-stored" });
const PUSH = Object.freeze({ repo: "acme/widgets", tips: ["a".repeat(40)], remote: "origin", urlIdentity: "github.com/acme/widgets", trackingTips: ["b".repeat(40)], epoch: "epoch-1" });
const quietMasker = { mask: async (text) => text, scan: async () => ({ hits: [], complete: true }) };

async function written({ home, atomic }) {
  const blockId = await writeBlockRecord({ home, atomic, hit: HIT, now: NOW });
  const block = atomic.readKind(BLOCK_KIND, blockPath(home, blockId)).value;
  await addEntry({ home, atomic, record: block, days: 30, now: NOW });
  const key = await ensureKey({ home, atomic });
  const pushId = await writePushRecord({ home, atomic, key, push: PUSH, now: NOW });
  const open = atomic.readKind(PUSH_KIND, pushRecordPath(home, pushId)).value;
  await clearPushRecord({ home, atomic, key, record: open, now: NOW });
  return [
    { label: "block record", schema: "block-record.schema.json", value: block },
    { label: "secrets-allow", schema: "secrets-allow.schema.json", value: atomic.readKind(ALLOW_KIND, allowPath(home)).value },
    { label: "push record", schema: "push-record.schema.json", value: open },
    { label: "cleared push record", schema: "push-record.schema.json", value: atomic.readKind(PUSH_KIND, pushRecordPath(home, pushId)).value },
  ];
}

export async function writerEmissions() {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "calmer-real-output-")));
  try {
    return await written({ home, atomic: createFsAtomic({ sinks: loadSinks(join(ASSETS_DIR, "sinks")), masker: quietMasker }) });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

export function manifestEmission(root) {
  const file = join(root, MANIFEST);
  const label = "pattern data manifest";
  if (!existsSync(file)) return { label, schema: "manifest.schema.json", problems: ["the file assets/data/secrets/manifest.json is missing"] };
  return { label, schema: "manifest.schema.json", value: JSON.parse(readFileSync(file, "utf8")) };
}
