import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { BUNDLE_KIND, PROOF_KIND, RECORD_KIND, SEND_KIND, UPSTREAM, UPSTREAM_SLUG, cloneDir, contribDir, listRecords, nextFixKey, readRecord, recordFile, writeRecord } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/record.mjs";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { SKILL_DIR, tmpDir } from "../seams/lib/tmp.mjs";

function setUp(t) {
  const home = join(tmpDir(t, "ct-record-"), "home");
  mkdirSync(home, { recursive: true });
  const atomic = createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker: seededMasker() });
  return { home, atomic };
}

const RECORD = Object.freeze({ v: 2, id: "FIX-1", key: "FIX-1", login: "alice", branch: "fix/fix-1", state: "started", mode: null, pull: null, issue: null, fork: null });

test("the upstream is ctxr-dev/calmer on github.com", () => {
  assert.deepEqual({ ...UPSTREAM }, { host: "github.com", owner: "ctxr-dev", repo: "calmer" });
  assert.equal(UPSTREAM_SLUG, "ctxr-dev/calmer");
});

test("the record module holds the stored name of every kind of a contribution, the send preview among them", () => {
  assert.deepEqual({ RECORD_KIND, BUNDLE_KIND, PROOF_KIND, SEND_KIND }, { RECORD_KIND: "contribute-record", BUNDLE_KIND: "contribute-bundle", PROOF_KIND: "contribute-proof", SEND_KIND: "contribute-send" });
});

test("the clone and the contribution folders live under the Calmer home", () => {
  assert.equal(cloneDir("/h"), "/h/clones/github.com/ctxr-dev/calmer");
  assert.equal(contribDir("/h", "FIX-1"), "/h/contrib/FIX-1");
  assert.equal(recordFile("/h", "FIX-1"), "/h/contrib/FIX-1/record.json");
});

test("an id that could leave the folder is refused", () => {
  for (const id of ["..", "a/b", "", "a\\b"]) assert.throws(() => contribDir("/h", id), /safe path segment/);
});

test("a record is written through the sink and read back", async (t) => {
  const { home, atomic } = setUp(t);
  await writeRecord({ atomic, home, record: RECORD });
  assert.equal(existsSync(recordFile(home, "FIX-1")), true);
  assert.deepEqual(readRecord({ home, id: "FIX-1" }), RECORD);
});

test("a missing record reads as null and a file of another shape is no record", (t) => {
  const { home } = setUp(t);
  assert.equal(readRecord({ home, id: "FIX-9" }), null);
  mkdirSync(join(home, "contrib", "FIX-8"), { recursive: true });
  writeFileSync(join(home, "contrib", "FIX-8", "record.json"), "[1]");
  assert.equal(readRecord({ home, id: "FIX-8" }), null);
});

test("a record that cannot be parsed or read stops the reader instead of reading as absent", (t) => {
  const { home } = setUp(t);
  mkdirSync(join(home, "contrib", "FIX-8"), { recursive: true });
  writeFileSync(join(home, "contrib", "FIX-8", "record.json"), "{ not json");
  assert.throws(() => readRecord({ home, id: "FIX-8" }), /a file of a contribution in your Calmer home cannot be read/);
  mkdirSync(join(home, "contrib", "FIX-7", "record.json"), { recursive: true });
  assert.throws(() => readRecord({ home, id: "FIX-7" }), /cannot be read/);
});

test("the records list holds every contribution once and skips strangers", async (t) => {
  const { home, atomic } = setUp(t);
  await writeRecord({ atomic, home, record: RECORD });
  await writeRecord({ atomic, home, record: { ...RECORD, id: "42", key: "42", pull: 7 } });
  mkdirSync(join(home, "contrib", "stray"), { recursive: true });
  writeFileSync(join(home, "contrib", "stray", "record.json"), "[1]");
  writeFileSync(join(home, "contrib", ".DS_Store"), "x");
  const records = listRecords({ home });
  assert.deepEqual(records.map((record) => record.id).sort(), ["42", "FIX-1"]);
  assert.equal(records.find((record) => record.id === "42").pull, 7);
  assert.deepEqual(listRecords({ home: join(home, "nowhere") }), []);
});

test("a damaged record stops the whole list, so a check that needs the records cannot pass on an empty list", async (t) => {
  const { home, atomic } = setUp(t);
  await writeRecord({ atomic, home, record: RECORD });
  mkdirSync(join(home, "contrib", "broken"), { recursive: true });
  writeFileSync(join(home, "contrib", "broken", "record.json"), "{ not json");
  assert.throws(() => listRecords({ home }), /cannot be read/);
});

test("the next fix key follows the highest FIX number in the home", async (t) => {
  const { home, atomic } = setUp(t);
  assert.equal(nextFixKey({ home }), "FIX-1");
  await writeRecord({ atomic, home, record: RECORD });
  await writeRecord({ atomic, home, record: { ...RECORD, id: "FIX-7", key: "FIX-7" } });
  await writeRecord({ atomic, home, record: { ...RECORD, id: "12", key: "12" } });
  assert.equal(nextFixKey({ home }), "FIX-8");
});

test("a record file is valid json with v 2", async (t) => {
  const { home, atomic } = setUp(t);
  await writeRecord({ atomic, home, record: RECORD });
  assert.equal(JSON.parse(readFileSync(recordFile(home, "FIX-1"), "utf8")).v, 2);
});
