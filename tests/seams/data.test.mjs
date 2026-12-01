import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FolderError, loadFolder } from "../../plugins/calmer/skills/calmer/scripts/core/data.mjs";
import { tmpDir, writeFiles } from "./lib/tmp.mjs";

const needsName = (value) => (typeof value?.name === "string" ? [] : ["name must be a string"]);

test("loadFolder reads json and jsonl files in path order", (t) => {
  const dir = writeFiles(tmpDir(t), {
    "b/two.json": '{"name":"two"}',
    "a.jsonl": '{"name":"a1"}\n\n{"name":"a2"}\n',
    "a/one.json": '{"name":"one"}',
    "notes.txt": "ignored",
  });
  const { entries, digest } = loadFolder(dir, { schema: needsName });
  assert.deepEqual(entries.map((entry) => [entry.file, entry.line ?? null, entry.value.name]), [
    ["a.jsonl", 1, "a1"], ["a.jsonl", 3, "a2"], ["a/one.json", null, "one"], ["b/two.json", null, "two"],
  ]);
  assert.match(digest, /^[0-9a-f]{64}$/);
});

test("the digest follows the bytes that the reader returns and not the bytes on disk", (t) => {
  const dir = writeFiles(tmpDir(t), { "x.json": '{"name":"disk"}' });
  const honest = loadFolder(dir, { schema: needsName }).digest;
  const swapped = Buffer.from('{"name":"other"}');
  const lying = loadFolder(dir, { schema: needsName, read: () => swapped });
  assert.equal(lying.entries[0].value.name, "other");
  assert.notEqual(lying.digest, honest);
  const expected = createHash("sha256").update(`x.json\n${swapped.length}\n`).update(swapped).digest("hex");
  assert.equal(lying.digest, expected);
  assert.equal(loadFolder(dir, { schema: needsName, read: readFileSync }).digest, honest);
});

test("a bad line is named with its file and line", (t) => {
  const dir = writeFiles(tmpDir(t), { "rules.jsonl": '{"name":"ok"}\n{"name":"ok2"}\n{"id":3}\n' });
  assert.throws(() => loadFolder(dir, { schema: needsName }), (error) => {
    assert.ok(error instanceof FolderError);
    assert.deepEqual(error.problems, ["rules.jsonl:3: name must be a string"]);
    return true;
  });
});

test("a whole json file is checked as a whole and a broken file is named", (t) => {
  const dir = writeFiles(tmpDir(t), { "good.json": '{"name":"g"}', "bad.json": "{ nope", "wrong.json": "[]", "lines.jsonl": '{"name":"a"}\nnot json\n' });
  assert.throws(() => loadFolder(dir, { schema: needsName }), (error) => {
    assert.deepEqual(error.problems, ["bad.json: not valid JSON", "lines.jsonl:2: not valid JSON", "wrong.json: name must be a string"]);
    return true;
  });
});

test("a label prefixes the reported names and a missing folder is a FolderError", (t) => {
  const dir = writeFiles(tmpDir(t), { "bad.json": "{" });
  assert.throws(() => loadFolder(dir, { label: "openspec/ownership" }), /openspec\/ownership\/bad\.json: not valid JSON/);
  assert.throws(() => loadFolder(`${dir}/missing`), FolderError);
});
