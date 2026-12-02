import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { dirname } from "node:path";
import { test } from "node:test";
import { governanceChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/change-host.mjs";
import { DIGEST, FACTS, LATER, NODE_ID, OTHER_DIGEST, READ_AT, WATCHED, atomic, bytesOf, failingReader, lineOf, parsedOf, portsOf, put, readerOf, recordPath, shown, storedRecord, tmpHome } from "./record-world.mjs";

const FINGERPRINT = "change-host.fingerprint";
const IDS = ["change-host.merge-methods", "change-host.required", "change-host.bypass", "change-host.queue", FINGERPRINT];
const CHANGED = { fingerprint: OTHER_DIGEST, watched: { ...WATCHED, mergeMethods: ["squash"], autoMerge: false } };

test("the first readable read stores the baseline and says so, next to the four other lines", async () => {
  const home = tmpHome();
  const lines = await governanceChecks(portsOf(home, readerOf()));
  assert.deepEqual(lines.map((entry) => [entry.id, entry.level]), IDS.map((id) => [id, "ok"]));
  assert.equal(lineOf(lines, FINGERPRINT).message, `Calmer stored the fingerprint of the rules it read (${shown(DIGEST)}). It will ask you when they change.`);
  assert.deepEqual(parsedOf(recordPath(home)), { v: 2, nodeId: NODE_ID, fingerprint: DIGEST, watched: WATCHED, readAt: LATER });
});

test("the second run with the same rules says the fingerprint is the stored one and writes nothing", async () => {
  const home = tmpHome();
  const path = await storedRecord(home);
  const before = bytesOf(path);
  const lines = await governanceChecks(portsOf(home, readerOf()));
  assert.equal(lineOf(lines, FINGERPRINT).level, "ok");
  assert.equal(lineOf(lines, FINGERPRINT).message, `governance fingerprint ${shown(DIGEST)}, the same as the one Calmer stored`);
  assert.equal(bytesOf(path), before);
  assert.equal(parsedOf(path).readAt, READ_AT);
});

test("rules that changed give a warning with the diff, the question and the command that accepts, and the file is not touched", async () => {
  const home = tmpHome();
  const path = await storedRecord(home);
  const before = bytesOf(path);
  const lines = await governanceChecks(portsOf(home, readerOf(CHANGED)));
  const line = lineOf(lines, FINGERPRINT);
  assert.equal(line.level, "warn");
  assert.equal(line.message, "The rules of this repository changed since Calmer last read them: merge methods: merge, squash -> squash; auto-merge: on -> off. Ask the user whether to read them again and adjust the repository settings. The stored fingerprint stays until they say yes. To accept, run: calmer doctor --accept-rules.");
  assert.deepEqual(lines.map((entry) => entry.id), IDS);
  assert.equal(bytesOf(path), before);
});

test("a change that the stored detail cannot show is still reported, with the fingerprints named", async () => {
  const home = tmpHome();
  const path = await storedRecord(home);
  put(path, `${JSON.stringify({ ...parsedOf(path), watched: {} })}\n`);
  const before = bytesOf(path);
  const line = lineOf(await governanceChecks(portsOf(home, readerOf({ fingerprint: OTHER_DIGEST }))), FINGERPRINT);
  assert.equal(line.level, "warn");
  assert.match(line.message, /^The rules of this repository changed since Calmer last read them: the stored record keeps no detail, so the fingerprint went from 0123456789ab to fedcba987654\. Ask the user/);
  assert.equal(bytesOf(path), before);
});

test("rules that cannot be read give the one failing line, and the stored file keeps its exact bytes", async () => {
  const home = tmpHome();
  const path = await storedRecord(home);
  const before = bytesOf(path);
  const lines = await governanceChecks(portsOf(home, failingReader()));
  assert.deepEqual(lines.map((entry) => [entry.id, entry.level]), [["change-host.governance", "fail"]]);
  assert.equal(lines[0].message, "the rules of this repository could not be read: HTTP 403: forbidden; the stored fingerprint was not changed");
  assert.equal(bytesOf(path), before);
});

test("rules that cannot be read on the first run store nothing and create no file", async () => {
  const home = tmpHome();
  const lines = await governanceChecks(portsOf(home, failingReader()));
  assert.equal(lines[0].level, "fail");
  assert.equal(existsSync(recordPath(home)), false);
  assert.equal(existsSync(dirname(recordPath(home))), false);
});

test("a file that holds only the key of another change gets the baseline added and keeps that key", async () => {
  const home = tmpHome();
  const path = recordPath(home);
  put(path, `${JSON.stringify({ v: 2, rootCommit: "0123456789abcdef0123456789abcdef01234567" })}\n`);
  const lines = await governanceChecks(portsOf(home, readerOf()));
  assert.match(lineOf(lines, FINGERPRINT).message, /^Calmer stored the fingerprint of the rules it read/);
  assert.equal(parsedOf(path).rootCommit, "0123456789abcdef0123456789abcdef01234567");
  assert.equal(parsedOf(path).fingerprint, DIGEST);
});

test("a file that is not JSON is moved aside and the baseline is stored, and the line names where the old file went", async () => {
  const home = tmpHome();
  const path = recordPath(home);
  put(path, "{ not json");
  const lines = await governanceChecks(portsOf(home, readerOf()));
  const names = readdirSync(dirname(path));
  const moved = names.find((name) => name.startsWith("fingerprint.json.corrupt-"));
  assert.ok(moved);
  assert.equal(lineOf(lines, FINGERPRINT).level, "ok");
  assert.equal(lineOf(lines, FINGERPRINT).message, `Calmer stored the fingerprint of the rules it read (${shown(DIGEST)}). It will ask you when they change. The earlier file could not be read and was moved to ${dirname(path)}/${moved}.`);
  assert.equal(parsedOf(path).fingerprint, DIGEST);
});

test("a file that is JSON but not a record is a warning that names the file and the command that replaces it, and it is not touched", async () => {
  const home = tmpHome();
  const path = recordPath(home);
  put(path, `${JSON.stringify({ v: 2, fingerprint: "not-a-digest" })}\n`);
  const before = bytesOf(path);
  const line = lineOf(await governanceChecks(portsOf(home, readerOf())), FINGERPRINT);
  assert.equal(line.level, "warn");
  assert.equal(line.message, `The stored fingerprint file ${path} is not a record Calmer can read, so the rules cannot be compared. Ask the user whether to store them again. To store them again, run: calmer doctor --accept-rules.`);
  assert.equal(bytesOf(path), before);
});

test("a file written by a newer calmer is a failing line that says the file was not changed, and the check does not throw", async () => {
  const home = tmpHome();
  const path = recordPath(home);
  put(path, `${JSON.stringify({ v: 3, fingerprint: DIGEST })}\n`);
  const before = bytesOf(path);
  const lines = await governanceChecks(portsOf(home, readerOf()));
  const line = lineOf(lines, FINGERPRINT);
  assert.equal(line.level, "fail");
  assert.match(line.message, /^the stored fingerprint could not be used: calmer: .*was written with on-disk v3; this calmer reads v2, so update calmer; the file was not changed$/);
  assert.equal(bytesOf(path), before);
});

test("accepting reads the rules again and stores the new fingerprint, the new detail and the time, and keeps the other keys", async () => {
  const home = tmpHome();
  const path = await storedRecord(home);
  put(path, `${JSON.stringify({ ...parsedOf(path), rootCommit: "0123456789abcdef0123456789abcdef01234567" })}\n`);
  const lines = await governanceChecks(portsOf(home, readerOf(CHANGED), { acceptRules: true }));
  assert.equal(lineOf(lines, FINGERPRINT).level, "ok");
  assert.equal(lineOf(lines, FINGERPRINT).message, `Calmer read the rules again and stored the new fingerprint (${shown(OTHER_DIGEST)}).`);
  assert.deepEqual(parsedOf(path), { v: 2, nodeId: NODE_ID, fingerprint: OTHER_DIGEST, watched: CHANGED.watched, readAt: LATER, rootCommit: "0123456789abcdef0123456789abcdef01234567" });
});

test("accepting when nothing is stored yet stores the baseline", async () => {
  const home = tmpHome();
  const lines = await governanceChecks(portsOf(home, readerOf(), { acceptRules: true }));
  assert.equal(lineOf(lines, FINGERPRINT).message, `Calmer read the rules again and stored the new fingerprint (${shown(DIGEST)}).`);
  assert.equal(parsedOf(recordPath(home)).fingerprint, DIGEST);
});

test("accepting rules that match the stored fingerprint says there was nothing to accept and writes nothing", async () => {
  const home = tmpHome();
  const path = await storedRecord(home);
  const before = bytesOf(path);
  const lines = await governanceChecks(portsOf(home, readerOf(), { acceptRules: true }));
  assert.equal(lineOf(lines, FINGERPRINT).message, `governance fingerprint ${shown(DIGEST)}, the same as the one Calmer stored; there was nothing to accept`);
  assert.equal(bytesOf(path), before);
});

test("accepting replaces a file that was not a record and keeps its other keys", async () => {
  const home = tmpHome();
  const path = recordPath(home);
  put(path, `${JSON.stringify({ v: 2, fingerprint: "not-a-digest", rootCommit: "abc" })}\n`);
  await governanceChecks(portsOf(home, readerOf(), { acceptRules: true }));
  assert.deepEqual(parsedOf(path), { v: 2, fingerprint: DIGEST, rootCommit: "abc", nodeId: NODE_ID, watched: WATCHED, readAt: LATER });
});

test("accepting when the rules cannot be read refuses with a failing line, and the file keeps its exact bytes", async () => {
  const home = tmpHome();
  const path = await storedRecord(home);
  const before = bytesOf(path);
  const lines = await governanceChecks(portsOf(home, failingReader(), { acceptRules: true }));
  assert.deepEqual(lines.map((entry) => [entry.id, entry.level]), [["change-host.governance", "fail"]]);
  assert.equal(lines[0].message, "the rules of this repository could not be read: HTTP 403: forbidden; --accept-rules did nothing and the stored fingerprint was not changed");
  assert.equal(bytesOf(path), before);
});

test("without a home, an identity or a store the check keeps its five lines and writes nothing", async () => {
  for (const missing of ["home", "identity", "atomic"]) {
    const home = tmpHome();
    const lines = await governanceChecks({ ...portsOf(home, readerOf()), [missing]: null });
    assert.deepEqual(lines.map((entry) => entry.id), IDS);
    assert.equal(lineOf(lines, FINGERPRINT).message, `governance fingerprint ${shown(DIGEST)}`);
    assert.equal(existsSync(recordPath(home)), false);
  }
});

test("a reader that gives no node id stores null and still compares by fingerprint", async () => {
  const home = tmpHome();
  await governanceChecks(portsOf(home, readerOf({ nodeId: null })));
  assert.equal(parsedOf(recordPath(home)).nodeId, null);
  const again = await governanceChecks(portsOf(home, readerOf({ nodeId: null })));
  assert.equal(lineOf(again, FINGERPRINT).message, `governance fingerprint ${shown(DIGEST)}, the same as the one Calmer stored`);
});

test("the facts of a reader that gives no watched inputs are stored with an empty detail", async () => {
  const home = tmpHome();
  await governanceChecks(portsOf(home, { read: async () => ({ ...FACTS, watched: undefined }) }));
  assert.deepEqual(parsedOf(recordPath(home)).watched, {});
});

test("a store that fails gives a failing fingerprint line next to the four others and the check does not throw", async () => {
  const home = tmpHome();
  const broken = { ...atomic, writeKind: async () => { throw new Error("EACCES: permission denied, open 'fingerprint.json'\nsecond line"); } };
  const lines = await governanceChecks(portsOf(home, readerOf(), { atomic: broken }));
  assert.deepEqual(lines.map((entry) => [entry.id, entry.level]), [...IDS.slice(0, 4).map((id) => [id, "ok"]), [FINGERPRINT, "fail"]]);
  assert.equal(lineOf(lines, FINGERPRINT).message, "the fingerprint could not be stored: EACCES: permission denied, open 'fingerprint.json'");
});

test("an identity that cannot be a folder name keeps the five lines and writes nothing", async () => {
  const home = tmpHome();
  const lines = await governanceChecks({ ...portsOf(home, readerOf()), identity: { host: "github.com", owner: "acme", repo: ".." } });
  assert.deepEqual(lines.map((entry) => entry.id), IDS);
  assert.equal(lineOf(lines, FINGERPRINT).message, `governance fingerprint ${shown(DIGEST)}`);
});

test("without a clock in the ports the time of the read is the time of the run", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(LATER));
  const home = tmpHome();
  await governanceChecks({ ...portsOf(home, readerOf()), now: undefined });
  assert.equal(parsedOf(recordPath(home)).readAt, LATER);
});
