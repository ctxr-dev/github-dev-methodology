import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { createBudget } from "../../plugins/calmer/skills/calmer/scripts/core/request/budget.mjs";
import { StoreUnavailable } from "../../plugins/calmer/skills/calmer/scripts/core/request/errors.mjs";
import { SCHEMA_VERSION, asideTarget, classifyStoreError, inspectStore, openStore, runtimeProblem, storePath } from "../../plugins/calmer/skills/calmer/scripts/core/request/store.mjs";
import { MINUTE, T0 } from "./lib/clock.mjs";
import { tmpDir } from "./lib/paths.mjs";

const ensureDirectory = async (dir) => mkdirSync(dir, { recursive: true });
const open = (path, options) => openStore(path, { ensureDirectory, ...options });
const GARBAGE = Buffer.alloc(8192, "this is not a database ");

test("one store per host and login, and the other login does not see a gate", async (t) => {
  const home = tmpDir(t);
  const mine = storePath(home, { host: "github.com", login: "alice" });
  const theirs = storePath(home, { host: "github.com", login: "bob" });
  assert.notEqual(mine, theirs);
  assert.equal(mine, storePath(home, { host: "GitHub.com", login: "ALICE" }));
  assert.ok(mine.endsWith(join("state", "github.com", "alice", "ratelimit.sqlite")));
  const [a, b] = [await open(mine), await open(theirs)];
  t.after(() => {
    a.close();
    b.close();
  });
  createBudget(a).tripSecondary(T0, null);
  assert.equal(createBudget(a).gateUntil("core", T0), T0 + MINUTE);
  assert.ok(createBudget(b).gateUntil("core", T0) <= T0);
});

test("the store is journal DELETE with a strict pace(k, v) table", async (t) => {
  const path = join(tmpDir(t), "s", "ratelimit.sqlite");
  (await open(path)).close();
  const db = new DatabaseSync(path);
  t.after(() => db.close());
  assert.equal(db.prepare("PRAGMA journal_mode").get().journal_mode, "delete");
  assert.deepEqual(db.prepare("PRAGMA table_info(pace)").all().map((column) => column.name), ["k", "v"]);
  assert.equal(db.prepare("PRAGMA user_version").get().user_version, SCHEMA_VERSION);
  assert.throws(() => db.prepare("INSERT INTO pace(k, v) VALUES('a', 'text')").run(), /cannot store TEXT/i);
});

test("get defaults to zero, set round-trips and a prefix never acts as a pattern", async (t) => {
  const kv = await open(join(tmpDir(t), "ratelimit.sqlite"));
  t.after(() => kv.close());
  assert.equal(kv.get("none"), 0);
  for (const key of ["gate:a", "gatex", "gate_b", "gate%c"]) kv.set(key, 5);
  kv.set("gate:a", 7);
  assert.equal(kv.get("gate:a"), 7);
  assert.deepEqual(kv.keys("gate:"), ["gate:a"]);
  assert.deepEqual(kv.keys("gate_"), ["gate_b"]);
  assert.deepEqual(kv.keys("gate%"), ["gate%c"]);
  assert.deepEqual(kv.keys("%"), []);
});

test("a transaction that throws leaves nothing behind and the store stays usable", async (t) => {
  const kv = await open(join(tmpDir(t), "ratelimit.sqlite"));
  t.after(() => kv.close());
  assert.throws(() => kv.transaction(() => {
    kv.set("x", 9);
    throw new RangeError("stop");
  }), RangeError);
  assert.equal(kv.get("x"), 0);
  assert.equal(kv.transaction(() => (kv.set("x", 3), kv.get("x"))), 3);
});

test("a corrupt file stops the store with the damaged reason and exit 7", async (t) => {
  const path = join(tmpDir(t), "ratelimit.sqlite");
  writeFileSync(path, GARBAGE);
  await assert.rejects(open(path), (error) => error instanceof StoreUnavailable && error.reason === "damaged" && error.exitCode === 7 && error.message.includes(path));
  assert.equal((await inspectStore(path)).state, "damaged");
});

test("a store from another format is refused, not rewritten", async (t) => {
  const path = join(tmpDir(t), "ratelimit.sqlite");
  const db = new DatabaseSync(path);
  db.exec("PRAGMA user_version = 99");
  db.close();
  await assert.rejects(open(path), (error) => error instanceof StoreUnavailable && error.reason === "format");
  assert.equal((await inspectStore(path)).state, "format");
});

test("a busy store is told apart from a corrupt one", async (t) => {
  const path = join(tmpDir(t), "ratelimit.sqlite");
  (await open(path)).close();
  const holder = new DatabaseSync(path);
  t.after(() => holder.close());
  holder.exec("BEGIN IMMEDIATE");
  const kv = await open(path, { busyTimeoutMs: 40 });
  t.after(() => kv.close());
  assert.equal(kv.get("write:tat"), 0);
  let caught = null;
  try {
    kv.transaction(() => kv.set("a", 1));
  } catch (error) {
    caught = error;
  }
  assert.notEqual(caught, null);
  assert.equal(classifyStoreError(caught).reason, "busy");
  holder.exec("ROLLBACK");
  holder.exec("BEGIN EXCLUSIVE");
  assert.equal((await inspectStore(path, { busyMs: 40 })).state, "busy");
});

test("the floor is Node 22.22.3 with a built-in SQLite", () => {
  assert.equal(runtimeProblem({ node: "22.22.3", sqlite: "3.50.0" }), null);
  assert.equal(runtimeProblem({ node: "26.1.0", sqlite: "3.54.1" }), null);
  assert.match(runtimeProblem({ node: "22.22.2", sqlite: "3.54.1" }), /22\.22\.3/);
  assert.match(runtimeProblem({ node: "22.21.9", sqlite: "3.54.1" }), /22\.22\.3/);
  assert.match(runtimeProblem({ node: "20.19.0", sqlite: "3.54.1" }), /22\.22\.3/);
  assert.match(runtimeProblem({ node: "22.22.3" }), /no built-in SQLite/);
});

test("an old runtime refuses before it touches the disk", async (t) => {
  const path = join(tmpDir(t), "never", "ratelimit.sqlite");
  await assert.rejects(open(path, { versions: { node: "22.0.0", sqlite: "3.45.0" } }), (error) => error instanceof StoreUnavailable && error.reason === "runtime" && error.exitCode === 7);
  assert.equal((await inspectStore(path)).state, "missing");
});

test("the aside name keeps the file next to the original and never overwrites an older one", () => {
  assert.equal(asideTarget("/h/state/github.com/me/ratelimit.sqlite", 123), "/h/state/github.com/me/ratelimit.sqlite.damaged-123");
  assert.notEqual(asideTarget("/x/ratelimit.sqlite", 1), asideTarget("/x/ratelimit.sqlite", 2));
});
