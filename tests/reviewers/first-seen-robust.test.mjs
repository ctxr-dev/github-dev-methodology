import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { withFirstSeen } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/first-seen.mjs";
import { HEAD, snapshotOf } from "./lib/snapshots.mjs";

const SKILL = join(import.meta.dirname, "..", "..", "plugins", "calmer", "skills", "calmer");
const sinks = loadSinks(join(SKILL, "assets", "sinks"));
const masker = { mask: async (text) => text, scan: async () => ({ hits: [], complete: true }) };
const FIRST = "2026-12-01T09:00:00.000Z";
const LATER = "2026-12-01T09:18:00.000Z";
const NOW = Date.parse("2026-12-01T09:20:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

const digestOf = (value) => createHash("sha256").update(String(value)).digest("hex").slice(0, 16);
const folderOf = (store) => join(store.home, "state", "first-seen");
const recordOf = (store, number) => join(folderOf(store), `${digestOf(`github.com/o/r#${number}`)}-${digestOf(HEAD)}.json`);

function homeOf(t) {
  const dir = mkdtempSync(join(tmpdir(), "first-seen-robust-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { home: dir, atomic: createFsAtomic({ sinks, masker }) };
}

const hostAt = (headPushedAt, number = 7) => ({ snapshot: async () => snapshotOf({ headPushedAt, id: `github.com/o/r#${number}` }) });
const seenAt = async (store, headPushedAt, { number = 7, now = NOW } = {}) =>
  (await withFirstSeen({ ctx: { runtime: store, now: () => now }, changeHost: hostAt(headPushedAt, number) }).snapshot(`o/r#${number}`)).headPushedAt;
const age = (path, days) => utimesSync(path, new Date(NOW - days * DAY), new Date(NOW - days * DAY));

test("a record that holds null is replaced, so the clock heals and the watch goes on", async (t) => {
  const store = homeOf(t);
  mkdirSync(folderOf(store), { recursive: true });
  writeFileSync(recordOf(store, 7), "null\n");
  assert.equal(await seenAt(store, FIRST), FIRST);
  assert.equal(await seenAt(store, LATER), FIRST);
});

test("a folder where the record belongs leaves the per-process clock in place and does not stop the watch", async (t) => {
  const store = homeOf(t);
  mkdirSync(recordOf(store, 7), { recursive: true });
  const outcome = await seenAt(store, LATER).then((seen) => seen, (error) => `the watch stopped: ${error.code}`);
  assert.equal(outcome, LATER);
});

test("a record that no sighting wrote for 30 days is removed at the next first sighting of a head, and a younger one stays", async (t) => {
  const store = homeOf(t);
  await seenAt(store, FIRST, { number: 8 });
  await seenAt(store, FIRST, { number: 9 });
  assert.equal(existsSync(recordOf(store, 8)) && existsSync(recordOf(store, 9)), true);
  age(recordOf(store, 8), 31);
  age(recordOf(store, 9), 29);
  assert.equal(await seenAt(store, LATER, { number: 7 }), LATER);
  assert.equal(existsSync(recordOf(store, 8)), false);
  assert.equal(existsSync(recordOf(store, 9)), true);
  assert.equal(existsSync(recordOf(store, 7)), true);
});

test("a record that is read and not written is not swept by a sighting of its own head", async (t) => {
  const store = homeOf(t);
  await seenAt(store, FIRST, { number: 7 });
  age(recordOf(store, 7), 40);
  assert.equal(await seenAt(store, LATER, { number: 7 }), FIRST);
  assert.equal(existsSync(recordOf(store, 7)), true);
});
