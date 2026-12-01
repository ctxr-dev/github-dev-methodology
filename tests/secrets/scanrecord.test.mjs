import assert from "node:assert/strict";
import { appendFileSync, cpSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ensureKey } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import {
  clearPushRecord, exactDigestOf, fileValues, findClearedRecord, pluginVersion, pushId, pushRecordPath, readPushRecord, recordRemote, remoteStatus, scanEpoch, secretsTreeDigest, urlIdentity, writePushRecord,
} from "../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs";
import { DAY, NOW, SECRETS_SRC, newEnv, tempDir } from "./controls/helpers.mjs";

const PUSH = {
  repo: "github.com/acme/shop",
  tips: ["a".repeat(40), "b".repeat(40)],
  remote: "origin",
  urlIdentity: urlIdentity("https://github.com/acme/shop.git"),
  trackingTips: ["c".repeat(40)],
  epoch: "e".repeat(64),
};

async function clearedRecord() {
  const env = newEnv();
  const key = await ensureKey(env);
  const id = await writePushRecord({ ...env, key, push: PUSH, now: NOW });
  const record = JSON.parse(readFileSync(pushRecordPath(env.home, id), "utf8"));
  await clearPushRecord({ ...env, key, record, now: NOW });
  return { ...env, key, id };
}

test("the same push gets the same id and any changed part another", () => {
  assert.match(pushId(PUSH), /^[0-9a-f]{16}$/);
  assert.equal(pushId(PUSH), pushId({ ...PUSH, tips: [...PUSH.tips].reverse() }));
  const changes = [{ tips: [PUSH.tips[0]] }, { remote: "upstream" }, { repo: "github.com/acme/other" }, { epoch: "f".repeat(64) }, { urlIdentity: urlIdentity("https://github.com/x/y.git") }, { trackingTips: [] }];
  for (const change of changes) assert.notEqual(pushId({ ...PUSH, ...change }), pushId(PUSH));
});

test("a push record is uncleared at first, keeps no ref name and no URL, and clears under a new MAC", async () => {
  const env = newEnv();
  const key = await ensureKey(env);
  const id = await writePushRecord({ ...env, key, push: PUSH, now: NOW });
  const record = JSON.parse(readFileSync(pushRecordPath(env.home, id), "utf8"));
  assert.deepEqual(Object.keys(record).sort(), ["at", "cleared", "epoch", "id", "mac", "remote", "repo", "tips", "v"]);
  assert.equal(record.cleared, false);
  assert.equal(findClearedRecord({ ...env, key, push: PUSH }), null);
  await clearPushRecord({ ...env, key, record, now: NOW });
  assert.equal(findClearedRecord({ ...env, key, push: PUSH }).cleared, true);
  assert.equal(await writePushRecord({ ...env, key, push: PUSH, now: NOW }), id);
  assert.notEqual(findClearedRecord({ ...env, key, push: PUSH }), null);
});

test("a cleared record copied under another push's name is not read", async () => {
  const { home, atomic, key, id } = await clearedRecord();
  const other = { ...PUSH, remote: "upstream" };
  copyFileSync(pushRecordPath(home, id), pushRecordPath(home, pushId(other)));
  assert.equal(findClearedRecord({ home, atomic, key, push: other }), null);
  assert.equal(readPushRecord({ home, atomic, key, id: pushId(other) }).status, "invalid");
});

test("the MAC covers id, repo, tips, remote, epoch and cleared and not at or v", async () => {
  const { home, atomic, key, id } = await clearedRecord();
  const path = pushRecordPath(home, id);
  const base = JSON.parse(readFileSync(path, "utf8"));
  const status = (change) => {
    writeFileSync(path, JSON.stringify({ ...base, ...change }));
    return readPushRecord({ home, atomic, key, id }).status;
  };
  for (const change of [{ tips: [PUSH.tips[0]] }, { repo: "x" }, { remote: "x" }, { epoch: "x".repeat(64) }, { cleared: false }]) assert.equal(status(change), "invalid");
  assert.equal(status({ at: "2000-01-01T00:00:00.000Z" }), "ok");
  assert.equal(readPushRecord({ home, atomic, key: null, id }).status, "invalid");
});

test("push records older than 30 days are deleted when a new one is written", async () => {
  const env = newEnv();
  const key = await ensureKey(env);
  const old = await writePushRecord({ ...env, key, push: PUSH, now: NOW - 31 * DAY });
  await writePushRecord({ ...env, key, push: { ...PUSH, remote: "upstream" }, now: NOW });
  assert.equal(readPushRecord({ ...env, key, id: old }).status, "missing");
});

test("the epoch changes with an edit anywhere under core/secrets and ignores the folder", () => {
  const first = tempDir("tree-a");
  const second = tempDir("tree-b");
  cpSync(SECRETS_SRC, first, { recursive: true });
  cpSync(SECRETS_SRC, second, { recursive: true });
  const base = secretsTreeDigest({ dir: first });
  assert.equal(secretsTreeDigest({ dir: second }), base);
  appendFileSync(join(first, "mask.mjs"), "\n");
  assert.notEqual(secretsTreeDigest({ dir: first }), base);
  mkdirSync(join(second, "sub"));
  writeFileSync(join(second, "sub", "x.mjs"), "x");
  assert.notEqual(secretsTreeDigest({ dir: second }), base);
});

test("each part of the epoch changes it, in any engine order", () => {
  const parts = { version: "2.0.0", treeDigest: "t", datasetDigest: "d", exactDigest: "x", allowDigest: "a", engines: [] };
  const base = scanEpoch(parts);
  const changes = [{ version: "2.0.1" }, { treeDigest: "u" }, { datasetDigest: "e" }, { exactDigest: "y" }, { allowDigest: "b" }, { engines: ["gitleaks"] }];
  for (const change of changes) assert.notEqual(scanEpoch({ ...parts, ...change }), base);
  assert.equal(scanEpoch({ ...parts, engines: ["b", "a"] }), scanEpoch({ ...parts, engines: ["a", "b"] }));
  assert.match(pluginVersion(), /^\d+\.\d+\.\d+/);
});

test("exact values come from files only and never from the environment", () => {
  const folder = tempDir("env");
  writeFileSync(join(folder, ".env"), "API_TOKEN=SEED-env-file-value-0001\nPLAIN=short\n");
  process.env.CALMER_TEST_API_TOKEN = "SEED-from-the-environment-0002";
  const values = fileValues({ folders: [folder] });
  delete process.env.CALMER_TEST_API_TOKEN;
  assert.deepEqual(values, ["SEED-env-file-value-0001"]);
  const key = Buffer.alloc(32, 4);
  assert.ok(fileValues({ folders: [folder], key }).includes(key.toString("hex")));
  assert.equal(exactDigestOf(values), exactDigestOf([...values].reverse()));
  assert.notEqual(exactDigestOf(values), exactDigestOf([]));
});

test("a changed URL, a missing entry and a bad MAC get the bare-URL rule", async () => {
  const env = newEnv();
  const key = await ensureKey(env);
  const base = { ...env, key, repo: "github.com/acme/shop", name: "origin", urlId: PUSH.urlIdentity };
  assert.equal(remoteStatus(base), "unknown");
  assert.deepEqual(await recordRemote(base), { written: true });
  assert.equal(remoteStatus(base), "known");
  assert.equal(remoteStatus({ ...base, urlId: urlIdentity("https://github.com/evil/other.git") }), "changed");
  const path = join(env.home, "state", "scan", "remotes", "github.com__acme__shop.json");
  const file = JSON.parse(readFileSync(path, "utf8"));
  file.remotes[0].urlId = urlIdentity("https://github.com/evil/other.git");
  writeFileSync(path, JSON.stringify(file));
  assert.equal(remoteStatus({ ...base, urlId: file.remotes[0].urlId }), "forged");
  assert.deepEqual(await recordRemote({ ...base, key: null }), { written: false });
});
