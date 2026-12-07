import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { STORE_KIND, asideTarget, damagedStores, listStoreFiles, moveStoreAside, openStore, storePath } from "../../plugins/calmer/skills/calmer/scripts/core/request/store.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { SINKS_DIR, tmpDir } from "./lib/paths.mjs";

const ensureDirectory = async (dir) => mkdirSync(dir, { recursive: true });
const GARBAGE = Buffer.alloc(8192, "this is not a database ");
const JOURNAL = Buffer.alloc(512, "a journal that lost its database ");
const atomicOf = () => createFsAtomic({ sinks: loadSinks(SINKS_DIR), masker: seededMasker() });
const where = (home, login, host = "github.com") => storePath(home, { host, login });

function put(path, bytes) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
}

test("the sink file maps the kind that moves a store aside", () => {
  const found = loadSinks(SINKS_DIR).kinds.get(STORE_KIND);
  assert.equal(found.slice, "request-layer");
  assert.equal(found.mode, "document");
});

test("listStoreFiles gives the host, the login and the path of each store in order, and ignores every other file and folder", async (t) => {
  const home = tmpDir(t);
  assert.deepEqual(listStoreFiles(home), []);
  mkdirSync(join(home, "state", "github.com", "empty"), { recursive: true });
  writeFileSync(join(home, "state", "tool-paths"), "{}");
  (await openStore(where(home, "bob"), { ensureDirectory })).close();
  (await openStore(where(home, "alice", "ghe.example.test"), { ensureDirectory })).close();
  assert.deepEqual(listStoreFiles(home), [
    { host: "ghe.example.test", login: "alice", path: where(home, "alice", "ghe.example.test") },
    { host: "github.com", login: "bob", path: where(home, "bob") },
  ]);
});

test("damagedStores names the damaged, the unreadable and the foreign-format stores and never a healthy, a new, a held or a missing one", async (t) => {
  const home = tmpDir(t);
  (await openStore(where(home, "good"), { ensureDirectory })).close();
  put(where(home, "fresh"), "");
  put(where(home, "garbage"), GARBAGE);
  put(where(home, "stuck"), GARBAGE);
  put(`${where(home, "stuck")}-journal`, JOURNAL);
  put(where(home, "foreign"), "");
  const foreign = new DatabaseSync(where(home, "foreign"));
  foreign.exec("PRAGMA user_version = 99");
  foreign.close();
  (await openStore(where(home, "held"), { ensureDirectory })).close();
  const holder = new DatabaseSync(where(home, "held"));
  t.after(() => holder.close());
  holder.exec("BEGIN EXCLUSIVE");
  mkdirSync(dirname(where(home, "gone")), { recursive: true });
  const found = await damagedStores(home, { busyMs: 40 });
  assert.deepEqual(found.map(({ host, login, state }) => [host, login, state]), [
    ["github.com", "foreign", "format"],
    ["github.com", "garbage", "damaged"],
    ["github.com", "stuck", "unreadable"],
  ]);
  assert.deepEqual(found.map((row) => row.path), ["foreign", "garbage", "stuck"].map((login) => where(home, login)));
  for (const row of found) assert.equal(typeof row.detail, "string");
});

test("a home with no state folder has no damaged store", async (t) => {
  assert.deepEqual(await damagedStores(tmpDir(t)), []);
});

test("moveStoreAside moves the store and its journal to the aside names, keeps every byte and leaves a path where the next write works", async (t) => {
  const home = tmpDir(t);
  const path = where(home, "alice");
  put(path, GARBAGE);
  put(`${path}-journal`, JOURNAL);
  const result = moveStoreAside(atomicOf(), path, 1234);
  assert.deepEqual(result, { moved: [asideTarget(`${path}-journal`, 1234), asideTarget(path, 1234)] });
  assert.equal(existsSync(path), false);
  assert.equal(existsSync(`${path}-journal`), false);
  assert.deepEqual(readFileSync(asideTarget(path, 1234)), GARBAGE);
  assert.deepEqual(readFileSync(asideTarget(`${path}-journal`, 1234)), JOURNAL);
  assert.deepEqual(await damagedStores(home), []);
  const kv = await openStore(path, { ensureDirectory });
  t.after(() => kv.close());
  kv.set("write:tat", 5);
  assert.equal(kv.get("write:tat"), 5);
});

test("moveStoreAside moves a store that has no journal", async (t) => {
  const path = where(tmpDir(t), "alice");
  put(path, GARBAGE);
  assert.deepEqual(moveStoreAside(atomicOf(), path, 9), { moved: [asideTarget(path, 9)] });
  assert.equal(existsSync(path), false);
});

test("moveStoreAside never overwrites an earlier aside file and leaves the store and its journal where they are", async (t) => {
  const path = where(tmpDir(t), "alice");
  put(path, GARBAGE);
  put(`${path}-journal`, JOURNAL);
  put(asideTarget(path, 7), "an earlier copy");
  assert.throws(() => moveStoreAside(atomicOf(), path, 7), /already exists/);
  assert.deepEqual(readFileSync(path), GARBAGE);
  assert.deepEqual(readFileSync(`${path}-journal`), JOURNAL);
  assert.equal(readFileSync(asideTarget(path, 7), "utf8"), "an earlier copy");
});

test("moveStoreAside leaves a store that is not there alone", async (t) => {
  const path = where(tmpDir(t), "alice");
  assert.deepEqual(moveStoreAside(atomicOf(), path, 5), { moved: [] });
});
