import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { IncompatibleFormat, SinkError, createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { RECORD_FILE, RECORD_KIND, fingerprintFile, loadRecord, storeRecord } from "../../plugins/calmer/skills/calmer/scripts/core/merge/governance-record.mjs";
import { SEED, seededMasker } from "../seams/lib/masker.mjs";
import { SKILL_DIR } from "../seams/lib/tmp.mjs";
import { IDENTITY } from "./transport-stub.mjs";

const made = [];
const tmpHome = () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "calmer-gov-record-")));
  made.push(dir);
  return dir;
};
after(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const sinks = loadSinks(join(SKILL_DIR, "assets/sinks"));
const atomic = createFsAtomic({ sinks, masker: seededMasker() });

const WATCHED = { mergeMethods: ["merge", "squash"], deleteBranchOnMerge: false, autoMerge: true, requiredChecks: ["build", "lint"], issueTypes: ["Bug", "Task"], lockedLabels: ["type:bug|d73a4a|Something is broken"] };
const FACTS = { nodeId: "R_kgDOAbCdEf", fingerprint: "ab".repeat(32), watched: WATCHED };
const READ_AT = "2026-12-01T10:00:00.000Z";
const LATER = "2026-12-02T10:00:00.000Z";

const pathIn = (home) => fingerprintFile(home, IDENTITY);
const put = (path, text) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
const parsed = (path) => JSON.parse(readFileSync(path, "utf8"));

test("the sink file named change-host maps the fingerprint kind as a machine file whose node id and digest refuse token-shaped values", () => {
  const sink = sinks.kinds.get(RECORD_KIND);
  assert.equal(RECORD_KIND, "change-host-fingerprint");
  assert.equal(sink.mode, "machine");
  assert.equal(sink.file.endsWith("change-host.json"), true);
  assert.equal(sink.fields.nodeId, "id");
  assert.equal(sink.fields.fingerprint, "digest");
  assert.equal(sink.integrity, undefined);
});

test("the file sits in the repository layer folder, next to config.json", () => {
  assert.equal(RECORD_FILE, "fingerprint.json");
  assert.equal(pathIn("/h"), join("/h", "repos", "github.com", "acme", "widgets", "fingerprint.json"));
  assert.equal(fingerprintFile("/h", { host: "local", owner: "x", repo: "tool" }), join("/h", "repos", "local", "tool", "fingerprint.json"));
});

test("a folder with no file loads as missing", () => {
  assert.deepEqual(loadRecord({ atomic, path: pathIn(tmpHome()) }), { status: "missing", record: null });
});

test("the first store creates the folder and writes exactly v, node id, fingerprint, watched and readAt, in that order", async () => {
  const path = pathIn(tmpHome());
  const written = await storeRecord({ atomic, path, previous: null, facts: FACTS, readAt: READ_AT });
  assert.deepEqual(parsed(path), { v: 2, nodeId: FACTS.nodeId, fingerprint: FACTS.fingerprint, watched: WATCHED, readAt: READ_AT });
  assert.deepEqual(Object.keys(parsed(path)), ["v", "nodeId", "fingerprint", "watched", "readAt"]);
  assert.equal(written.path, path);
  const loaded = loadRecord({ atomic, path });
  assert.equal(loaded.status, "stored");
  assert.equal(loaded.record.fingerprint, FACTS.fingerprint);
});

test("a store keeps the keys it does not own, such as the root commit that the lease change writes into the same file", async () => {
  const path = pathIn(tmpHome());
  put(path, `${JSON.stringify({ v: 2, rootCommit: "0123456789abcdef0123456789abcdef01234567" })}\n`);
  const first = loadRecord({ atomic, path });
  assert.equal(first.status, "unwritten");
  await storeRecord({ atomic, path, previous: first.record, facts: FACTS, readAt: READ_AT });
  assert.equal(parsed(path).rootCommit, "0123456789abcdef0123456789abcdef01234567");
  assert.equal(parsed(path).fingerprint, FACTS.fingerprint);
  const second = loadRecord({ atomic, path });
  assert.equal(second.status, "stored");
  await storeRecord({ atomic, path, previous: second.record, facts: { ...FACTS, fingerprint: "cd".repeat(32) }, readAt: LATER });
  assert.deepEqual(parsed(path), { v: 2, rootCommit: "0123456789abcdef0123456789abcdef01234567", nodeId: FACTS.nodeId, fingerprint: "cd".repeat(32), watched: WATCHED, readAt: LATER });
});

test("a file that is not JSON is moved aside by the reader and loads as corrupt, so a store then starts clean", async () => {
  const home = tmpHome();
  const path = pathIn(home);
  put(path, "{ not json");
  const loaded = loadRecord({ atomic, path });
  assert.equal(loaded.status, "corrupt");
  assert.match(loaded.movedTo, /fingerprint\.json\.corrupt-\d+$/);
  assert.equal(readFileSync(loaded.movedTo, "utf8"), "{ not json");
  await storeRecord({ atomic, path, previous: loaded.record, facts: FACTS, readAt: READ_AT });
  assert.deepEqual(readdirSync(dirname(path)).sort(), ["fingerprint.json", loaded.movedTo.split("/").pop()].sort());
  assert.equal(parsed(path).fingerprint, FACTS.fingerprint);
});

test("a file that is JSON but not a record is invalid and is left byte for byte", () => {
  for (const text of ["[]\n", `${JSON.stringify({ v: 1, fingerprint: FACTS.fingerprint })}\n`, `${JSON.stringify({ v: 2, fingerprint: "not-a-digest" })}\n`, `${JSON.stringify({ v: 2, fingerprint: FACTS.fingerprint, nodeId: 7 })}\n`, `${JSON.stringify({ v: 2, fingerprint: FACTS.fingerprint, nodeId: FACTS.nodeId, watched: [] })}\n`]) {
    const path = pathIn(tmpHome());
    put(path, text);
    assert.equal(loadRecord({ atomic, path }).status, "invalid", text);
    assert.equal(readFileSync(path, "utf8"), text);
  }
});

test("a record whose node id is null is valid, and one written by a newer calmer is refused with the reader's own error", () => {
  const path = pathIn(tmpHome());
  put(path, `${JSON.stringify({ v: 2, nodeId: null, fingerprint: FACTS.fingerprint, watched: WATCHED, readAt: READ_AT })}\n`);
  assert.equal(loadRecord({ atomic, path }).status, "stored");
  const newer = pathIn(tmpHome());
  put(newer, `${JSON.stringify({ v: 3, fingerprint: FACTS.fingerprint })}\n`);
  assert.throws(() => loadRecord({ atomic, path: newer }), IncompatibleFormat);
});

test("a fingerprint or a node id that looks like a token is refused, and the old file is intact", async () => {
  const path = pathIn(tmpHome());
  await storeRecord({ atomic, path, previous: null, facts: FACTS, readAt: READ_AT });
  const before = readFileSync(path, "utf8");
  const previous = loadRecord({ atomic, path }).record;
  await assert.rejects(storeRecord({ atomic, path, previous, facts: { ...FACTS, fingerprint: SEED }, readAt: LATER }), SinkError);
  await assert.rejects(storeRecord({ atomic, path, previous, facts: { ...FACTS, nodeId: SEED }, readAt: LATER }), SinkError);
  assert.equal(readFileSync(path, "utf8"), before);
});

test("a legacy base64 node id is stored as it is, because the node id is an identifier and not a secret", async () => {
  const path = pathIn(tmpHome());
  const nodeId = "MDEwOlJlcG9zaXRvcnkxMjk2MjY5";
  await storeRecord({ atomic, path, previous: null, facts: { ...FACTS, nodeId }, readAt: READ_AT });
  assert.equal(parsed(path).nodeId, nodeId);
});

test("a store with no node id writes null, never a missing key", async () => {
  const path = pathIn(tmpHome());
  await storeRecord({ atomic, path, previous: null, facts: { ...FACTS, nodeId: undefined }, readAt: READ_AT });
  assert.equal(parsed(path).nodeId, null);
});
