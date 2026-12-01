import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ALLOW_VERSION, allowMac, readAllowlist } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/allow-read.mjs";
import { tmpDir } from "../../seams/lib/tmp.mjs";
import { syntheticMasker, tokenRule } from "./maskers.mjs";

const KEY = Buffer.alloc(32, 7);
const NOW = Date.parse("2026-12-01T00:00:00.000Z");
const VALUE = "tkn_a1b2c3d4e5f6";

function entry(overrides = {}) {
  const base = { id: "7f3a", salt: "c0fb08c08a57cd80c6e7c473b4acdc84", rule: "t/rule-0", repo: "o/r", file: "docker-compose.dev.yml", createdAt: "2026-11-28T09:00:00.000Z", expiresAt: "2026-12-28T09:00:00.000Z", ...overrides };
  return { ...base, mac: overrides.mac ?? allowMac(KEY, base, VALUE) };
}

function folder(t, entries, { key = KEY, version = ALLOW_VERSION } = {}) {
  const dir = tmpDir(t, "allow-");
  writeFileSync(join(dir, "secrets-allow.json"), JSON.stringify({ v: version, entries }));
  if (key !== null) writeFileSync(join(dir, "secrets.key"), key);
  return { path: join(dir, "secrets-allow.json"), keyPath: join(dir, "secrets.key"), dir };
}

const asked = (overrides = {}) => ({ rule: "t/rule-0", value: VALUE, repo: "o/r", file: "docker-compose.dev.yml", ...overrides });
const read = (locations, extra = {}) => readAllowlist({ ...locations, now: NOW, ...extra });

test("an entry covers its value in its file of its repository and nothing else", (t) => {
  const allow = read(folder(t, [entry()]));
  assert.equal(allow.ok, true);
  assert.equal(allow.active, 1);
  assert.equal(allow.covers(asked()), true);
  assert.equal(allow.covers(asked({ value: `${VALUE}x` })), false);
  assert.equal(allow.covers(asked({ file: "other.yml" })), false);
  assert.equal(allow.covers(asked({ repo: "o/other" })), false);
  assert.equal(allow.covers(asked({ rule: "t/rule-1" })), false);
  assert.equal(allow.covers(asked({ value: undefined })), false);
});

test("an expired entry and a tampered entry cover nothing", (t) => {
  assert.equal(read(folder(t, [entry({ expiresAt: "2026-11-30T23:59:59.999Z" })])).covers(asked()), false);
  assert.equal(read(folder(t, [entry({ expiresAt: "2026-11-30T23:59:59.999Z" })])).active, 0);
  const forged = entry({ mac: "0".repeat(64) });
  assert.equal(read(folder(t, [forged])).covers(asked()), false);
  const forgedRule = { ...entry(), rule: "t/rule-9" };
  assert.equal(read(folder(t, [forgedRule])).covers(asked({ rule: "t/rule-9" })), false);
  const salted = { ...entry(), salt: "d0fb08c08a57cd80c6e7c473b4acdc84" };
  assert.equal(read(folder(t, [salted])).covers(asked()), false);
});

test("without the key, with a short key or with a bad document every entry is inert", (t) => {
  assert.equal(read(folder(t, [entry()], { key: null })).covers(asked()), false);
  assert.equal(read(folder(t, [entry()], { key: null })).ok, false);
  assert.equal(read(folder(t, [entry()], { key: Buffer.alloc(31, 7) })).covers(asked()), false);
  assert.equal(read(folder(t, [entry()], { version: 1 })).covers(asked()), false);
  const broken = folder(t, [entry()]);
  writeFileSync(broken.path, "{ not json");
  assert.equal(read(broken).covers(asked()), false);
  assert.equal(readAllowlist({ path: join(broken.dir, "missing.json"), keyPath: broken.keyPath, now: NOW }).covers(asked()), false);
});

test("malformed entries are ignored and the good ones still count", (t) => {
  const allow = read(folder(t, [null, 5, { id: "x" }, entry({ salt: "zz" }), entry()]));
  assert.equal(allow.active, 1);
  assert.equal(allow.covers(asked()), true);
});

test("reading never writes and never creates the key", (t) => {
  const locations = folder(t, [entry()], { key: null });
  const before = readdirSync(locations.dir).sort();
  const stamp = statSync(locations.path).mtimeMs;
  const opened = [];
  const recording = (path) => {
    opened.push(path);
    return readFileSync(path);
  };
  read(locations, { read: recording });
  assert.deepEqual(readdirSync(locations.dir).sort(), before);
  assert.equal(statSync(locations.path).mtimeMs, stamp);
  assert.ok(opened.every((path) => path.startsWith(locations.dir)));
});

test("the outbound check lets a covered value go for its file and refuses it for another", async (t) => {
  const { masker } = syntheticMasker(t, [tokenRule(0)]);
  const allow = read(folder(t, [entry()]));
  const text = `image: x\nvalue: ${VALUE}`;
  await masker.assertSendable(text, { allow, repo: "o/r", file: "docker-compose.dev.yml" });
  await assert.rejects(masker.assertSendable(text, { allow, repo: "o/r", file: "other.yml" }), { code: "secret" });
  await assert.rejects(masker.assertSendable(`${text}\nother: tkn_z9y8x7w6v5u4`, { allow, repo: "o/r", file: "docker-compose.dev.yml" }), { code: "secret" });
  await assert.rejects(masker.assertSendable(text, { repo: "o/r", file: "docker-compose.dev.yml" }), { code: "secret" });
});

test("the MAC covers the salt as bytes, the rule, a zero byte and the value", () => {
  const base = { salt: "00ff00ff00ff00ff", rule: "a/b" };
  const mac = allowMac(KEY, base, "value");
  assert.match(mac, /^[0-9a-f]{64}$/);
  assert.notEqual(allowMac(KEY, { ...base, rule: "a/bc" }, "value"), mac);
  assert.notEqual(allowMac(KEY, { ...base, rule: "a/" }, "bvalue"), mac);
  assert.notEqual(allowMac(Buffer.alloc(32, 8), base, "value"), mac);
});
