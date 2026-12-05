import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { FolderError } from "../../plugins/calmer/skills/calmer/scripts/core/data.mjs";
import {
  IncompatibleFormat, SinkError, checkSinkFile, createFsAtomic, loadSinks,
} from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { createOutput } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { MASKED, SEED, seededMasker } from "./lib/masker.mjs";
import { tmpDir, writeFiles } from "./lib/tmp.mjs";

const SINK = {
  v: 2,
  slice: "sample",
  kinds: [
    { kind: "note", pattern: "notes/*.md", mode: "document" },
    {
      kind: "record",
      pattern: "records/*.json",
      mode: "machine",
      fields: { id: "id", count: "number", digest: "digest", "owner.path": "path", "items[].label": "enum", state: "enum" },
      integrity: ["mac", "salt"],
    },
  ],
};

function setup(t, masker = seededMasker()) {
  const root = writeFiles(tmpDir(t), { "sinks/sample.json": JSON.stringify(SINK) });
  const atomic = createFsAtomic({ sinks: loadSinks(join(root, "sinks")), masker, clock: () => 1700 });
  return { root, atomic, masker };
}

test("a sink file names its slice, v and kinds, and a bad one is refused", () => {
  assert.deepEqual(checkSinkFile(SINK), []);
  const problems = checkSinkFile({ v: 1, slice: "", kinds: [{ kind: "Bad", pattern: "", mode: "other", fields: { a: "wide" } }] }).join("\n");
  for (const text of ["v must be 2", "slice must name", "lower-case name", "path pattern", "document or machine", "fields must map"]) assert.match(problems, new RegExp(text));
  assert.match(checkSinkFile({ v: 2, slice: "x", kinds: [{ kind: "a", pattern: "p", mode: "document", fields: {} }] }).join("\n"), /takes no fields/);
});

test("a file kind that no sink file maps is refused and writes nothing", async (t) => {
  const { root, atomic } = setup(t);
  await assert.rejects(() => atomic.writeKind("unmapped", join(root, "x.json"), { v: 2 }), (error) => error instanceof SinkError && /unmapped/.test(error.message));
  assert.equal(existsSync(join(root, "x.json")), false);
});

test("a kind mapped twice and a file named for another slice are refused", (t) => {
  const root = writeFiles(tmpDir(t), { "a/one.json": JSON.stringify({ ...SINK, slice: "one" }), "a/two.json": JSON.stringify({ ...SINK, slice: "other" }) });
  assert.throws(() => loadSinks(join(root, "a")), (error) => error instanceof FolderError && /already mapped by one\.json/.test(error.message) && /must equal its slice/.test(error.message));
});

test("a document is masked at write and masked again when it is printed through the output seam", async (t) => {
  const { root, atomic } = setup(t);
  await atomic.writeKind("note", join(root, "notes/a.md"), `handoff ${SEED}`);
  assert.equal(readFileSync(join(root, "notes/a.md"), "utf8"), `handoff ${MASKED}`);
  writeFileSync(join(root, "notes/old.md"), "written before a fix: LATER-PATTERN");
  const printed = [];
  const later = { mask: (text) => text.replaceAll("LATER-PATTERN", "****") };
  await createOutput({ out: (text) => printed.push(text), masker: later }).line(atomic.readKind("note", join(root, "notes/old.md")).text);
  assert.deepEqual(printed, ["written before a fix: ****\n"]);
});

test("the file seam offers exactly the methods that the product calls", (t) => {
  const { atomic } = setup(t);
  assert.deepEqual(Object.keys(atomic).sort(), ["copyFileKind", "createExclusive", "readKind", "removeEmptyDirKind", "removeKind", "writeKind"]);
});

test("a machine file refuses a token in a typed field, names the field and keeps the old file", async (t) => {
  const { root, atomic } = setup(t);
  const path = join(root, "records/a.json");
  await atomic.writeKind("record", path, { v: 2, id: "abc", count: 1 });
  const before = readFileSync(path, "utf8");
  await assert.rejects(() => atomic.writeKind("record", path, { v: 2, id: SEED }), /the field "id" holds a token-shaped value/);
  await assert.rejects(() => atomic.writeKind("record", path, { v: 2, count: SEED }), /the field "count" holds a token-shaped value/);
  await assert.rejects(() => atomic.writeKind("record", path, { v: 2, digest: SEED }), /the field "digest" holds a token-shaped value/);
  await assert.rejects(() => atomic.writeKind("record", path, { v: 2, owner: { path: SEED } }), /"owner\.path"/);
  await assert.rejects(() => atomic.writeKind("record", path, { v: 2, items: [{ label: SEED }] }), /"items\[\]\.label"/);
  assert.equal(readFileSync(path, "utf8"), before);
});

test("a machine file masks free text and never refuses it, and leaves an integrity field alone", async (t) => {
  const { root, atomic } = setup(t);
  const path = join(root, "records/b.json");
  await atomic.writeKind("record", path, { v: 2, comment: `hostile ${SEED}`, mac: SEED, salt: SEED, id: "ok" });
  const { value } = atomic.readKind("record", path);
  assert.equal(value.comment, `hostile ${MASKED}`);
  assert.equal(value.mac, SEED);
  assert.equal(value.salt, SEED);
});

test("a machine write needs v 2 and leaves no temporary file and mode 0600", async (t) => {
  const { root, atomic } = setup(t);
  await assert.rejects(() => atomic.writeKind("record", join(root, "records/c.json"), { id: "x" }), /"v": 2/);
  await atomic.writeKind("record", join(root, "records/c.json"), { v: 2, id: "x" });
  assert.deepEqual(readdirSync(join(root, "records")), ["c.json"]);
  assert.equal(statSync(join(root, "records/c.json")).mode & 0o777, 0o600);
});

test("a symlink as the target is refused and nothing is written through it", async (t) => {
  const { root, atomic } = setup(t);
  const target = join(root, "victim.txt");
  writeFileSync(target, "original");
  symlinkSync(target, join(root, "notes-link.md"));
  await assert.rejects(() => atomic.writeKind("note", join(root, "notes-link.md"), "overwritten"), /symlink/);
  assert.equal(readFileSync(target, "utf8"), "original");
});

test("a malformed machine file is moved aside and reported, never deleted", (t) => {
  const { root, atomic } = setup(t);
  const path = join(root, "records/bad.json");
  writeFiles(root, { "records/bad.json": "{ not json" });
  const result = atomic.readKind("record", path);
  assert.deepEqual(result, { status: "corrupt", movedTo: `${path}.corrupt-1700` });
  assert.equal(existsSync(path), false);
  assert.equal(readFileSync(result.movedTo, "utf8"), "{ not json");
  assert.deepEqual(atomic.readKind("record", path), { status: "missing" });
});

test("a newer on-disk v is refused with exit 6 and the file is unchanged", (t) => {
  const { root, atomic } = setup(t);
  const path = join(root, "records/new.json");
  writeFiles(root, { "records/new.json": '{"v":3}' });
  assert.throws(() => atomic.readKind("record", path), (error) => error instanceof IncompatibleFormat && error.exitCode === 6 && /v3/.test(error.message));
  assert.equal(readFileSync(path, "utf8"), '{"v":3}');
});

test("property: a typed field is refused exactly when it holds the token, and accepted values round-trip", async (t) => {
  const { root, atomic } = setup(t);
  const path = join(root, "records/p.json");
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const word = () => `w${Math.floor(next() * 1e6).toString(36)}`;
  const maybeToken = () => (next() < 0.3 ? `${word()}${SEED}` : word());
  await atomic.writeKind("record", path, { v: 2, id: "start" });
  for (let round = 0; round < 200; round += 1) {
    const value = { v: 2, id: maybeToken(), state: maybeToken(), digest: maybeToken(), count: maybeToken(), owner: { path: maybeToken() }, items: [{ label: maybeToken() }], comment: maybeToken(), mac: maybeToken() };
    const typed = [value.id, value.state, value.digest, value.count, value.owner.path, value.items[0].label];
    const before = readFileSync(path, "utf8");
    if (typed.some((text) => text.includes(SEED))) {
      await assert.rejects(() => atomic.writeKind("record", path, value), SinkError);
      assert.equal(readFileSync(path, "utf8"), before);
    } else {
      await atomic.writeKind("record", path, value);
      const stored = atomic.readKind("record", path).value;
      assert.deepEqual({ ...stored, comment: undefined }, { ...value, comment: undefined });
      assert.equal(stored.mac, value.mac);
      assert.equal(stored.comment.includes(SEED), false);
    }
  }
});

test("createExclusive makes a 0600 file once and reports the loser of a race", async (t) => {
  const { root, atomic } = setup(t);
  const path = join(root, "records", "key.json");
  const bytes = Buffer.from([0, 1, 2, 255]);
  assert.deepEqual(atomic.createExclusive("record", path, bytes), { created: true });
  assert.deepEqual(atomic.createExclusive("record", path, Buffer.from([9])), { created: false });
  assert.deepEqual(readFileSync(path), bytes);
  assert.equal(statSync(path).mode & 0o777, 0o600);
  assert.deepEqual(readdirSync(join(root, "records")), ["key.json"]);
  assert.throws(() => atomic.createExclusive("unknown", path, bytes), SinkError);
  const link = join(root, "records", "link.json");
  symlinkSync(path, link);
  assert.throws(() => atomic.createExclusive("record", link, bytes), SinkError);
});

test("copyFileKind copies raw bytes once, keeps the mode and refuses symlinks", async (t) => {
  const { root, atomic } = setup(t);
  const source = join(root, "src.json");
  const bytes = Buffer.from(`TOKEN=${SEED}\n\u0000\u00ff`, "latin1");
  writeFileSync(source, bytes, { mode: 0o640 });
  const dest = join(root, "records", "deep", "copy.json");
  assert.deepEqual(atomic.copyFileKind("record", source, dest), { status: "copied" });
  assert.deepEqual(readFileSync(dest), bytes);
  assert.equal(statSync(dest).mode & 0o777, 0o640);
  assert.equal(statSync(join(root, "records", "deep")).mode & 0o777, 0o700);
  writeFileSync(source, "other");
  assert.deepEqual(atomic.copyFileKind("record", source, dest), { status: "exists" });
  assert.deepEqual(readFileSync(dest), bytes);
  assert.deepEqual(readdirSync(join(root, "records", "deep")), ["copy.json"]);
  const link = join(root, "link.json");
  symlinkSync(source, link);
  assert.throws(() => atomic.copyFileKind("record", link, join(root, "records", "x.json")), SinkError);
  const destLink = join(root, "records", "dest-link.json");
  symlinkSync(join(root, "elsewhere.json"), destLink);
  assert.throws(() => atomic.copyFileKind("record", source, destLink), SinkError);
  assert.equal(existsSync(join(root, "elsewhere.json")), false);
  assert.throws(() => atomic.copyFileKind("unknown", source, join(root, "records", "y.json")), SinkError);
});

test("removeEmptyDirKind removes only an empty folder and refuses symlinks and unmapped kinds", (t) => {
  const { root, atomic } = setup(t);
  const empty = join(root, "records", "empty");
  mkdirSync(empty, { recursive: true });
  assert.deepEqual(atomic.removeEmptyDirKind("record", empty), { removed: true });
  assert.equal(existsSync(empty), false);
  assert.deepEqual(atomic.removeEmptyDirKind("record", empty), { removed: false });
  const full = join(root, "records", "full");
  writeFiles(full, { "a.json": "{}" });
  assert.deepEqual(atomic.removeEmptyDirKind("record", full), { removed: false });
  assert.deepEqual(readdirSync(full), ["a.json"]);
  const target = join(root, "elsewhere");
  mkdirSync(target);
  const link = join(root, "records", "link");
  symlinkSync(target, link);
  assert.throws(() => atomic.removeEmptyDirKind("record", link), SinkError);
  assert.equal(existsSync(target), true);
  assert.throws(() => atomic.removeEmptyDirKind("unknown", empty), SinkError);
});
