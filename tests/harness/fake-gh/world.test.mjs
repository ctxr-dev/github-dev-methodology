import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { appendEntry, readEntries } from "../../helpers/fake-gh/log.mjs";
import { clock, emptyWorld, nextId, withWorld } from "../../helpers/fake-gh/world.mjs";
import { tmpDir } from "../../seams/lib/tmp.mjs";

const WORLD_URL = new URL("../../helpers/fake-gh/world.mjs", import.meta.url).href;

test("a missing world file starts from the empty world and a change is saved for the next call", (t) => {
  const path = join(tmpDir(t), "world.json");
  withWorld(path, (world) => {
    assert.deepEqual(world, emptyWorld());
    world.marker = "kept";
  });
  assert.equal(withWorld(path, (world) => world.marker), "kept");
  assert.equal(existsSync(`${path}.lock`), false);
});

test("the lock is released when the change throws and the world is not saved", (t) => {
  const path = join(tmpDir(t), "world.json");
  withWorld(path, (world) => {
    world.marker = "before";
  });
  assert.throws(() => withWorld(path, (world) => {
    world.marker = "half";
    throw new Error("boom");
  }), /boom/);
  assert.equal(existsSync(`${path}.lock`), false);
  assert.equal(withWorld(path, (world) => world.marker), "before");
});

test("a stale lock is broken and a fresh lock is waited for until the timeout", (t) => {
  const path = join(tmpDir(t), "world.json");
  mkdirSync(`${path}.lock`);
  const old = new Date(Date.now() - 120_000);
  utimesSync(`${path}.lock`, old, old);
  assert.equal(withWorld(path, () => "ran"), "ran");
  mkdirSync(`${path}.lock`);
  assert.throws(() => withWorld(path, () => "never", { waitMs: 60 }), /could not lock/);
});

test("eight processes that each add 25 times lose no update", (t) => {
  const path = join(tmpDir(t), "world.json");
  const script = `import { withWorld } from ${JSON.stringify(WORLD_URL)}; for (let i = 0; i < 25; i += 1) withWorld(${JSON.stringify(path)}, (world) => { world.count = (world.count ?? 0) + 1; });`;
  const children = Array.from({ length: 8 }, () => spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8" }));
  assert.deepEqual(children.map((child) => child.status), Array(8).fill(0), children.map((child) => child.stderr).join(""));
  assert.equal(withWorld(path, (world) => world.count), 200);
});

test("ids and the clock only move forward", () => {
  const world = emptyWorld({ clock: { now: "2030-01-01T00:00:00.000Z", stepSeconds: 5 } });
  assert.deepEqual([nextId(world), nextId(world), nextId(world)], [1, 2, 3]);
  assert.equal(clock(world).tick(), "2030-01-01T00:00:05.000Z");
  assert.equal(clock(world).tick(), "2030-01-01T00:00:10.000Z");
  assert.equal(clock(world).now(), "2030-01-01T00:00:10.000Z");
});

test("the log keeps entries in order and a missing log is empty", (t) => {
  const path = join(tmpDir(t), "calls.jsonl");
  assert.deepEqual(readEntries(path), []);
  appendEntry(path, { n: 1, argv: ["api", "/user"] });
  appendEntry(path, { n: 2, argv: ["--version"] });
  assert.deepEqual(readEntries(path), [{ n: 1, argv: ["api", "/user"] }, { n: 2, argv: ["--version"] }]);
});
