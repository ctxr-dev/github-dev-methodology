import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SKILL = fileURLToPath(new URL("../../plugins/calmer/skills/calmer/", import.meta.url));
const sourcesIn = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sourcesIn(join(dir, entry.name)) : entry.name.endsWith(".mjs") ? [join(dir, entry.name)] : []));
const SOURCES = sourcesIn(join(SKILL, "scripts")).map((path) => ({ path, text: readFileSync(path, "utf8") }));
const json = (relative) => JSON.parse(readFileSync(join(SKILL, relative), "utf8"));
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const readsKey = (id) => SOURCES.filter(({ text }) => new RegExp(`\\bread\\(\\s*"${escaped(id)}"\\s*\\)`).test(text)).map(({ path }) => path);
const readsLimit = (key) => SOURCES.filter(({ text }) => new RegExp(`limits\\??\\.${escaped(key)}\\b`).test(text)).map(({ path }) => path);

test("the reader rule finds a key that a source reads and misses one that no source reads", () => {
  assert.ok(SOURCES.length > 50);
  assert.ok(readsKey("review.draft_first").length > 0);
  assert.deepEqual(readsKey("review.no_such_row"), []);
  assert.deepEqual(readsLimit("noSuchLimit"), []);
});

test("every registry row of review-people.json has a reader in the scripts", () => {
  const rows = json("assets/registry/review-people.json");
  assert.ok(rows.length >= 6);
  const unread = rows.map((row) => row.id).filter((id) => readsKey(id).length === 0);
  assert.deepEqual(unread, []);
});

test("every limit of the data file review-people.json has a reader in the scripts", () => {
  const limits = Object.keys(json("assets/data/review-people.json").limits);
  assert.deepEqual(limits.sort(), ["perPerson", "waiting"]);
  const unread = limits.filter((key) => readsLimit(key).length === 0);
  assert.deepEqual(unread, []);
});
