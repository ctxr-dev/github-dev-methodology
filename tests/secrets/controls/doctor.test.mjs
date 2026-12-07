import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { doctorChecks, secretsCheck } from "../../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/secrets-controls.mjs";
import { STATED_LIMITS, recordUnknownShape } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/toolresult.mjs";
import { addEntry, readBlockRecord, writeBlockRecord } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { DAY, NOW, SECRETS_SRC, dataDirWith, newEnv, tempDir } from "./helpers.mjs";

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

test("the Secrets line states the Codex and failed-call result limits so doctor can show them (R1-03)", () => {
  const { home, atomic } = newEnv();
  const dataDir = dataDirWith({ ageDays: 10 });
  const { message, lines } = secretsCheck({ home, atomic, dataDir, now: NOW });
  assert.ok(lines.includes(STATED_LIMITS.codex));
  assert.ok(lines.includes(STATED_LIMITS.failedCalls));
  assert.ok(message.includes(STATED_LIMITS.codex));
  assert.ok(message.includes(STATED_LIMITS.failedCalls));
});

test("core/secrets reads no switch", () => {
  const files = readdirSync(SECRETS_SRC).filter((name) => name.endsWith(".mjs"));
  for (const name of files) assert.doesNotMatch(readFileSync(join(SECRETS_SRC, name), "utf8"), /switch/i, name);
});

test("doctorChecks gives the Secrets line as the bridge did: lines joined, each one in the details, and nothing without a home", () => {
  const { home, atomic } = newEnv();
  const assetsDir = tempDir("assets");
  mkdirSync(join(assetsDir, "data"));
  cpSync(dataDirWith({ ageDays: 130 }), join(assetsDir, "data", "secrets"), { recursive: true });
  assert.deepEqual(doctorChecks({ home: null, atomic, assetsDir, now: NOW }), []);
  const line = doctorChecks({ home, atomic, assetsDir, now: NOW });
  const found = secretsCheck({ home, atomic, dataDir: join(assetsDir, "data", "secrets"), now: NOW });
  assert.deepEqual(line, { id: "secrets", level: "warn", message: found.lines.join("; "), details: found.lines });
  assert.match(line.message, /130 days old.*; switch: the secret checks are on; secrets\.key does not exist yet/);
});

test("F038: the Secrets line counts the results of an unknown shape per client, in the approved wording, and stays ok", async () => {
  const { home, atomic } = newEnv();
  const dataDir = dataDirWith({ ageDays: 10 });
  const quiet = secretsCheck({ home, atomic, dataDir, now: NOW });
  assert.ok(!quiet.lines.some((entry) => entry.startsWith("results of an unknown shape")));
  for (const [client, count] of [["claude", 3], ["omp", 1]]) {
    for (let index = 0; index < count; index += 1) await recordUnknownShape({ atomic, home, client, record: { tool: "mcp__srv__tool", keys: ["deeper"] }, now: () => NOW });
  }
  const found = secretsCheck({ home, atomic, dataDir, now: NOW });
  const line = "results of an unknown shape: 3 on claude, 1 on omp. Calmer masked every string in them and kept the tool and key names, never a value, in state/mask-unknown.<client>.";
  assert.equal(found.lines.indexOf(line), found.lines.indexOf(STATED_LIMITS.codex) - 1);
  assert.equal(found.level, "ok");
  assert.equal(found.loud, false);
});
