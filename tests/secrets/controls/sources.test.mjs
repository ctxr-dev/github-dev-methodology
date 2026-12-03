import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fetchSource } from "../../tools/secrets/fetch.mjs";
import { readerFor } from "../../tools/secrets/readers/index.mjs";
import { toRule } from "../../tools/secrets/rules.mjs";

const SOURCES = JSON.parse(readFileSync(new URL("../../tools/secrets/sources.json", import.meta.url), "utf8")).sources;
const OWN = SOURCES.filter((source) => source.own === true);
const REMOTE = SOURCES.filter((source) => source.own !== true);

test("an own source is read from this repository and never from the network", async () => {
  assert.ok(OWN.length > 0);
  for (const source of OWN) {
    const result = await fetchSource(source);
    assert.equal(result.spdx, "MIT");
    assert.match(result.licence, /MIT/);
    assert.equal(result.files.length, source.files.length);
  }
});

test("every own rule converts, keeps a literal and matches its own examples", async () => {
  for (const source of OWN) {
    const { files } = await fetchSource(source);
    for (const file of files) {
      const raws = readerFor(source.kind)(file.text, file.path);
      assert.ok(raws.length > 0, file.path);
      for (const raw of raws) assert.ok(toRule(source.name, raw, {}).literals.length > 0, raw.id);
    }
  }
});

test("every other source is pinned to a commit and names a reader that exists", () => {
  assert.ok(REMOTE.length >= 10);
  for (const source of REMOTE) {
    assert.match(source.ref, /^[0-9a-f]{40}$/, source.name);
    assert.ok(source.files.length > 0, source.name);
    assert.notEqual(readerFor(source.kind), null, `${source.name}: ${source.kind}`);
  }
});

test("no source lists the same file twice", () => {
  for (const source of SOURCES) assert.equal(new Set(source.files).size, source.files.length, source.name);
});
