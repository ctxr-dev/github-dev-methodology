import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  changeDigests, check, listSpecDigests, name, sha256, touchedSpecs,
} from "../tools/openspec/guards/receipts.mjs";
import {
  archivedDir, mainSpecPath, put, simulateArchive, tempRoot,
} from "./chain-fixtures.mjs";
import {
  ALPHA_DELTA, chainOfTwo, FIRST_SPEC, receiptFile, T1,
} from "./receipts-fixtures.mjs";

test("the guard is named receipts", () => {
  assert.equal(name, "receipts");
});

test("sha256 is the lowercase hex digest", () => {
  assert.equal(sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("the digest of the delta files is the sha256 of a sha256sum manifest sorted by path", () => {
  const root = tempRoot("golden");
  put(root, `${archivedDir("c")}/specs/process/b/spec.md`, "bb");
  put(root, `${archivedDir("c")}/specs/process/a/spec.md`, "aaaa  \n");
  const manifest = [
    "c6a5c4b8e51ef236338c48a28db598f25a0e44a8d1af1d5005f7690188480bbd  process/a/spec.md",
    `${sha256("bb")}  process/b/spec.md`,
    "",
  ].join("\n");
  assert.deepEqual(changeDigests(join(root, archivedDir("c"))), { delta: sha256(manifest) });
});

test("the manifest is sorted by the full path, so process/a-b comes before process/a", () => {
  const root = tempRoot("sort");
  put(root, `${archivedDir("c")}/specs/process/a/spec.md`, "1");
  put(root, `${archivedDir("c")}/specs/process/a-b/spec.md`, "2");
  const manifest = `${sha256("2")}  process/a-b/spec.md\n${sha256("1")}  process/a/spec.md\n`;
  assert.deepEqual(changeDigests(join(root, archivedDir("c"))), { delta: sha256(manifest) });
});

test("files in a change that are not a capability spec.md do not enter the delta digest", () => {
  const root = tempRoot("only-specs");
  put(root, `${archivedDir("c")}/specs/process/a/spec.md`, "1");
  const before = changeDigests(join(root, archivedDir("c")));
  put(root, `${archivedDir("c")}/specs/process/a/notes.md`, "x");
  put(root, `${archivedDir("c")}/specs/spec.md`, "y");
  put(root, `${archivedDir("c")}/proposal.md`, "z");
  assert.deepEqual(changeDigests(join(root, archivedDir("c"))), before);
});

test("a change folder with no specs has the digest of an empty manifest", () => {
  const root = tempRoot("empty-delta");
  put(root, `${archivedDir("c")}/proposal.md`, "text");
  assert.deepEqual(changeDigests(join(root, archivedDir("c"))), {
    delta: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  });
});

test("base.json adds a base digest that is the sha256 of its bytes", () => {
  const root = tempRoot("base-digest");
  put(root, `${archivedDir("c")}/base.json`, "{}\n");
  assert.equal(changeDigests(join(root, archivedDir("c"))).base, sha256("{}\n"));
});

test("spec digests are keyed by the path under openspec and ignore other files", () => {
  const root = tempRoot("spec-keys");
  put(root, mainSpecPath("process/alpha"), "a");
  put(root, "openspec/specs/process/alpha/notes.md", "ignored");
  put(root, "openspec/specs/.hidden/spec.md", "ignored");
  put(root, "openspec/specs/spec.md", "ignored");
  assert.deepEqual(listSpecDigests(root), { "specs/process/alpha/spec.md": sha256("a") });
});

test("touchedSpecs keeps created, changed and removed files and drops the unchanged", () => {
  const touched = touchedSpecs(
    { "specs/a/spec.md": "1", "specs/b/spec.md": "2", "specs/c/spec.md": "3" },
    { "specs/a/spec.md": "1", "specs/b/spec.md": "22", "specs/d/spec.md": "4" },
  );
  assert.deepEqual(touched, {
    before: { "specs/b/spec.md": "2", "specs/c/spec.md": "3" },
    after: { "specs/b/spec.md": "22", "specs/d/spec.md": "4" },
  });
});

test("an empty tree passes", async () => {
  assert.deepEqual(await check({ root: tempRoot("empty") }), []);
});

test("a tree with no openspec folder at all passes without throwing", async () => {
  assert.deepEqual(await check({ root: tempRoot("bare").replace(/$/, "/missing") }), []);
});

test("a chain of two receipts that touch one file twice passes", async () => {
  assert.deepEqual(await check({ root: chainOfTwo() }), []);
});

test("the first receipt records an empty before and the digests it creates", () => {
  const root = tempRoot("first");
  const receipt = simulateArchive(root, {
    change: "first", time: T1, deltas: { "process/alpha": ALPHA_DELTA }, specs: { "process/alpha": FIRST_SPEC },
  });
  assert.deepEqual(receipt.before, {});
  assert.deepEqual(receipt.after, { "specs/process/alpha/spec.md": sha256(FIRST_SPEC) });
  assert.equal(receipt.change, "first");
  assert.equal(receipt.openspec, "1.14.1");
  assert.equal(receipt.time, T1);
  assert.deepEqual(receipt.checks, ["delta-lint", "validate"]);
  assert.equal(receipt.base, undefined);
});

test("receipts are written as one file per change with a trailing newline", () => {
  const root = chainOfTwo();
  const text = readFileSync(receiptFile(root, "second"), "utf8");
  assert.ok(text.endsWith("}\n"));
  assert.deepEqual(Object.keys(JSON.parse(text)), ["change", "openspec", "time", "delta", "checks", "before", "after"]);
});
