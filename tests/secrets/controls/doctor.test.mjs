import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { secretsCheck } from "../../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/secrets-controls.mjs";
import { addEntry, readBlockRecord, writeBlockRecord } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { DAY, NOW, SECRETS_SRC, dataDirWith, newEnv } from "./helpers.mjs";

const HIT = { rule: "github-pat", repo: "github.com/acme/shop", file: "docker-compose.dev.yml", value: "SEED-doctor-line-value-0001", preview: "SEED-d****...(27)" };

test("the Secrets line shows the list age, the switch, a missing key and each live entry", async () => {
  const { home, atomic } = newEnv();
  const dataDir = dataDirWith({ ageDays: 130 });
  const first = secretsCheck({ home, atomic, dataDir, now: NOW });
  assert.equal(first.loud, true);
  assert.match(first.message, /130 days old/);
  assert.match(first.message, /secrets\.key does not exist yet/);
  assert.match(first.message, /the secret checks are on/);
  const id = await writeBlockRecord({ home, atomic, hit: HIT, now: NOW });
  await addEntry({ home, atomic, record: readBlockRecord({ home, atomic, id }), days: 12, now: NOW });
  const line = secretsCheck({ home, atomic, dataDir, now: NOW }).lines.find((entry) => entry.startsWith("allowed"));
  assert.equal(line, `allowed ${id}: rule github-pat, repo github.com/acme/shop, file docker-compose.dev.yml, 12 days left`);
  assert.doesNotMatch(secretsCheck({ home, atomic, dataDir, now: NOW }).message, /secrets\.key does not exist/);
  assert.ok(Date.parse("2026-12-13") > NOW - DAY);
});

test("core/secrets reads no switch", () => {
  const files = readdirSync(SECRETS_SRC).filter((name) => name.endsWith(".mjs"));
  for (const name of files) assert.doesNotMatch(readFileSync(join(SECRETS_SRC, name), "utf8"), /switch/i, name);
});
