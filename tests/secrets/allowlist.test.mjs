import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { AllowError, addEntry, allowDigest, blockPath, ensureKey, keyPath, lifetimeDays, liveEntries, loadAllowlist, loadKey, readBlockRecord, recordBlock, writeBlockRecord } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { allowMac } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/allow-read.mjs";
import { DAY, NOW, fixedRandom, newEnv } from "./controls/helpers.mjs";

const HIT = { rule: "github-pat", repo: "github.com/acme/shop", file: "docker-compose.dev.yml", value: "SEED-throwaway-compose-value-0001", preview: "SEED-t****...(33)" };

test("the key is made at the first record with mode 0600 and a reader never makes it", async () => {
  const { home, atomic } = newEnv();
  assert.equal(loadKey(home), null);
  assert.equal(loadAllowlist({ home, now: NOW }).ok, false);
  assert.equal(loadKey(home), null);
  const id = await writeBlockRecord({ home, atomic, hit: HIT, now: NOW });
  assert.equal(loadKey(home).length, 32);
  assert.equal(statSync(keyPath(home)).mode & 0o777, 0o600);
  assert.match(id, /^[0-9a-f]{4,}$/);
});

test("a second creator that gets EEXIST reads the finished key", async () => {
  const { home, atomic } = newEnv();
  const raced = {
    ...atomic,
    createExclusive: async (kind, path, bytes) => {
      await atomic.createExclusive(kind, path, fixedRandom(9)(32));
      return atomic.createExclusive(kind, path, bytes);
    },
  };
  const key = await ensureKey({ home, atomic: raced, random: fixedRandom(5) });
  assert.deepEqual(key, Buffer.alloc(32, 9));
  assert.deepEqual(await ensureKey({ home, atomic, random: fixedRandom(7) }), key);
});

test("a block record holds the salted HMAC and never the value", async () => {
  const { home, atomic } = newEnv();
  const id = await writeBlockRecord({ home, atomic, hit: HIT, now: NOW, random: fixedRandom(3) });
  const text = readFileSync(blockPath(home, id), "utf8");
  const record = JSON.parse(text);
  assert.deepEqual(Object.keys(record).sort(), ["at", "file", "id", "mac", "preview", "repo", "rule", "salt", "v"]);
  assert.equal(record.mac, allowMac(loadKey(home), record, HIT.value));
  assert.ok(!text.includes(HIT.value));
  assert.equal(readBlockRecord({ home, atomic, id }).id, id);
  assert.equal(readBlockRecord({ home, atomic, id: "../x" }), null);
  assert.equal(readBlockRecord({ home, atomic, id: "ffff" }), null);
});

test("an entry copies salt and mac, lasts 30 days by default and 365 at most", async () => {
  const { home, atomic } = newEnv();
  const id = await writeBlockRecord({ home, atomic, hit: HIT, now: NOW });
  const record = readBlockRecord({ home, atomic, id });
  const entry = await addEntry({ home, atomic, record, now: NOW });
  assert.equal(entry.salt, record.salt);
  assert.equal(entry.mac, record.mac);
  assert.equal(Date.parse(entry.expiresAt) - NOW, 30 * DAY);
  const long = await addEntry({ home, atomic, record, days: 400, now: NOW });
  assert.equal(Date.parse(long.expiresAt) - NOW, 365 * DAY);
  assert.equal(lifetimeDays(undefined), 30);
  assert.throws(() => lifetimeDays(0), AllowError);
  assert.throws(() => lifetimeDays(1.5), AllowError);
  assert.equal(liveEntries({ home, atomic, now: NOW }).length, 1);
  const file = join(home, "secrets-allow.json");
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.ok(!readFileSync(file, "utf8").includes(HIT.value));
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(file, "utf8"))).sort(), ["entries", "v"]);
});

test("an entry covers one value in one file of one repository", async () => {
  const { home, atomic } = newEnv();
  const id = await writeBlockRecord({ home, atomic, hit: HIT, now: NOW });
  await addEntry({ home, atomic, record: readBlockRecord({ home, atomic, id }), now: NOW });
  const list = loadAllowlist({ home, now: NOW });
  const same = { rule: HIT.rule, value: HIT.value, repo: HIT.repo, file: HIT.file };
  assert.equal(list.covers(same), true);
  for (const change of [{ file: "other.yml" }, { repo: "github.com/acme/other" }, { value: `${HIT.value}x` }, { rule: "other-rule" }]) assert.equal(list.covers({ ...same, ...change }), false);
  assert.equal(loadAllowlist({ home, now: NOW + 31 * DAY }).covers(same), false);
});

test("a state folder that cannot be written keeps the deny and leaves no half file", async () => {
  const { home, atomic } = newEnv();
  mkdirSync(join(home, "state"), { recursive: true });
  writeFileSync(join(home, "state", "scan"), "not a folder");
  assert.deepEqual(await recordBlock({ home, atomic, hit: HIT, now: NOW }), { id: null });
  assert.deepEqual(readdirSync(join(home, "state")), ["scan"]);
});

test("the active-allowlist digest covers live ids and expiry times only", async () => {
  const { home, atomic } = newEnv();
  const empty = allowDigest({ home, atomic, now: NOW });
  const id = await writeBlockRecord({ home, atomic, hit: HIT, now: NOW });
  await addEntry({ home, atomic, record: readBlockRecord({ home, atomic, id }), now: NOW });
  const one = allowDigest({ home, atomic, now: NOW });
  assert.notEqual(one, empty);
  assert.equal(allowDigest({ home, atomic, now: NOW + 31 * DAY }), empty);
  const other = await writeBlockRecord({ home, atomic, hit: { ...HIT, value: `${HIT.value}2` }, now: NOW });
  await addEntry({ home, atomic, record: readBlockRecord({ home, atomic, id: other }), now: NOW });
  assert.notEqual(allowDigest({ home, atomic, now: NOW }), one);
});

test("block records older than 30 days are deleted when a new one is written", async () => {
  const { home, atomic } = newEnv();
  const old = await writeBlockRecord({ home, atomic, hit: HIT, now: NOW - 31 * DAY });
  await writeBlockRecord({ home, atomic, hit: { ...HIT, value: `${HIT.value}2` }, now: NOW });
  assert.equal(readBlockRecord({ home, atomic, id: old }), null);
});
