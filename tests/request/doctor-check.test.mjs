import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { requestLayerCheck } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/request-layer.mjs";
import { openStore } from "../../plugins/calmer/skills/calmer/scripts/core/request/store.mjs";
import { tmpDir } from "./lib/paths.mjs";

const ensureDirectory = async (dir) => mkdirSync(dir, { recursive: true });

test("a missing, a new and a used store are all fine", async (t) => {
  const path = join(tmpDir(t), "ratelimit.sqlite");
  assert.equal((await requestLayerCheck(path)).level, "ok");
  const kv = await openStore(path, { ensureDirectory });
  assert.equal((await requestLayerCheck(path)).level, "ok");
  kv.set("write:tat", 5);
  kv.close();
  const used = await requestLayerCheck(path);
  assert.deepEqual({ id: used.id, level: used.level, state: used.state }, { id: "request-layer", level: "ok", state: "ok" });
});

test("a corrupt store is reported as damaged with the exact repair command", async (t) => {
  const path = join(tmpDir(t), "ratelimit.sqlite");
  writeFileSync(path, Buffer.alloc(8192, "this is not a database "));
  const found = await requestLayerCheck(path);
  assert.equal(found.level, "error");
  assert.equal(found.state, "damaged");
  assert.match(found.message, /damaged/);
  assert.match(found.message, /calmer cleanup --only state/);
  assert.ok(found.message.includes(path));
});

test("a store that another process holds is busy, not damaged", async (t) => {
  const path = join(tmpDir(t), "ratelimit.sqlite");
  (await openStore(path, { ensureDirectory })).close();
  const holder = new DatabaseSync(path);
  t.after(() => holder.close());
  holder.exec("BEGIN EXCLUSIVE");
  const found = await requestLayerCheck(path, { busyMs: 40 });
  assert.equal(found.state, "busy");
  assert.equal(found.level, "ok");
  assert.doesNotMatch(found.message, /is damaged/);
});

test("a store from another format and an old runtime are errors that name the cause", async (t) => {
  const path = join(tmpDir(t), "ratelimit.sqlite");
  const db = new DatabaseSync(path);
  db.exec("PRAGMA user_version = 99");
  db.close();
  const format = await requestLayerCheck(path);
  assert.deepEqual({ level: format.level, state: format.state }, { level: "error", state: "format" });
  const runtime = await requestLayerCheck(path, { versions: { node: "20.0.0", sqlite: "3.45.0" } });
  assert.deepEqual({ level: runtime.level, state: runtime.state }, { level: "error", state: "runtime" });
  assert.match(runtime.message, /22\.22\.3/);
});

test("checking never changes the store file", async (t) => {
  const path = join(tmpDir(t), "ratelimit.sqlite");
  writeFileSync(path, Buffer.alloc(8192, "this is not a database "));
  await requestLayerCheck(path);
  assert.equal((await requestLayerCheck(path)).state, "damaged");
});
