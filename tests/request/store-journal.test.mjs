import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { StoreUnavailable } from "../../plugins/calmer/skills/calmer/scripts/core/request/errors.mjs";
import { SCHEMA_VERSION, openStore } from "../../plugins/calmer/skills/calmer/scripts/core/request/store.mjs";
import { tmpDir } from "./lib/paths.mjs";

const ensureDirectory = async (dir) => mkdirSync(dir, { recursive: true });
const open = (path, options) => openStore(path, { ensureDirectory, ...options });
const journalOf = (db) => db.prepare("PRAGMA journal_mode").get().journal_mode;

function walStore(t, { seed = true } = {}) {
  const path = join(tmpDir(t), "ratelimit.sqlite");
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL");
  if (seed) db.exec(`CREATE TABLE pace(k TEXT PRIMARY KEY, v INTEGER NOT NULL) STRICT, WITHOUT ROWID; INSERT INTO pace VALUES('write:tat', 5); PRAGMA user_version = ${SCHEMA_VERSION}`);
  return { path, db };
}

test("R5-OU-33: a store file left in WAL is switched to DELETE on open, keeps its rows and leaves no -wal or -shm file", async (t) => {
  const { path, db } = walStore(t);
  assert.equal(journalOf(db), "wal");
  db.close();
  const kv = await open(path);
  assert.equal(kv.get("write:tat"), 5);
  kv.set("write:tat", 6);
  kv.close();
  const check = new DatabaseSync(path);
  t.after(() => check.close());
  assert.equal(journalOf(check), "delete");
  assert.equal(existsSync(`${path}-wal`), false);
  assert.equal(existsSync(`${path}-shm`), false);
});

test("R5-OU-33: an empty file that was set to WAL before the table existed is switched too", async (t) => {
  const { path, db } = walStore(t, { seed: false });
  db.close();
  (await open(path)).close();
  const check = new DatabaseSync(path);
  t.after(() => check.close());
  assert.equal(journalOf(check), "delete");
});

test("R5-OU-33: a WAL store that another connection still holds open is refused as busy, never used in WAL", async (t) => {
  const { path, db } = walStore(t);
  t.after(() => db.close());
  await assert.rejects(open(path, { busyTimeoutMs: 40 }), (error) => error instanceof StoreUnavailable && error.reason === "busy" && error.exitCode === 7 && error.message.includes(path));
  assert.equal(journalOf(db), "wal");
});
