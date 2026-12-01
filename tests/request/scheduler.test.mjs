import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { directoryEnsurer } from "../../plugins/calmer/skills/calmer/scripts/core/request/directory.mjs";
import { RateLimited, StoreUnavailable } from "../../plugins/calmer/skills/calmer/scripts/core/request/errors.mjs";
import { createMemoryKv } from "../../plugins/calmer/skills/calmer/scripts/core/request/kv.mjs";
import { createLoginScheduler, createScheduler } from "../../plugins/calmer/skills/calmer/scripts/core/request/scheduler.mjs";
import { LIMITS } from "../../plugins/calmer/skills/calmer/scripts/core/request/timing.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { DAY, MINUTE, SECOND, T0, createClock } from "./lib/clock.mjs";
import { SINKS_DIR, tmpDir } from "./lib/paths.mjs";

const outcome = (kind, extra = {}) => ({ verdict: { kind, failure: kind !== "ok", retryAfterMs: null, resetAtMs: null, resource: null, ...extra } });

function setup(options = {}) {
  const clock = createClock();
  const kv = createMemoryKv();
  const scheduler = createScheduler({ openStore: async () => kv, path: "/store/ratelimit.sqlite", now: clock.now, sleep: clock.sleep, random: () => 0.5, ...options });
  return { clock, kv, scheduler };
}

function script(...outcomes) {
  const calls = [];
  return {
    calls,
    execute: async () => {
      calls.push(1);
      return outcomes[Math.min(calls.length, outcomes.length) - 1];
    },
  };
}

const busyError = () => Object.assign(new Error("database is locked"), { code: "ERR_SQLITE_ERROR", errcode: 5, errstr: "database is locked" });

test("a write that met a 502 or a transport error is not repeated", async () => {
  for (const kind of ["server", "transport"]) {
    const { scheduler } = setup();
    const run = script(outcome(kind));
    const result = await scheduler.run({ write: true }, run.execute);
    assert.equal(run.calls.length, 1, kind);
    assert.equal(result.verdict.kind, kind);
    assert.equal(result.attempts, 1);
  }
});

test("a read that always receives a 502 is attempted three times and then fails", async () => {
  const { scheduler } = setup();
  const run = script(outcome("server"));
  const result = await scheduler.run({}, run.execute);
  assert.equal(run.calls.length, 3);
  assert.equal(result.attempts, 3);
  assert.equal(result.verdict.failure, true);
});

test("a read that recovers on the second attempt stops there", async () => {
  const { scheduler } = setup();
  const run = script(outcome("transport"), outcome("ok"));
  const result = await scheduler.run({}, run.execute);
  assert.equal(run.calls.length, 2);
  assert.equal(result.verdict.kind, "ok");
});

test("a rate-limited write is retried after the gate, and three limits in a row end at three attempts", async () => {
  const first = setup();
  const retry = script(outcome("secondary", { retryAfterMs: SECOND }), outcome("ok"));
  assert.equal((await first.scheduler.run({ write: true }, retry.execute)).verdict.kind, "ok");
  assert.equal(retry.calls.length, 2);
  const second = setup();
  const always = script(outcome("secondary", { retryAfterMs: SECOND }));
  const result = await second.scheduler.run({ write: true }, always.execute);
  assert.equal(always.calls.length, 3);
  assert.equal(result.verdict.kind, "secondary");
});

test("a secondary gate holds every resource and a primary gate holds only its own", async () => {
  const { scheduler, clock, kv } = setup();
  kv.set("gate:all", T0 + 2 * MINUTE);
  const started = [];
  await scheduler.run({ resource: "graphql" }, async () => (started.push(clock.now()), outcome("ok")));
  assert.ok(started[0] >= T0 + 2 * MINUTE);
  const other = setup();
  other.kv.set("gate:core", T0 + 2 * MINUTE);
  const at = [];
  await other.scheduler.run({ resource: "graphql" }, async () => (at.push(other.clock.now()), outcome("ok")));
  assert.equal(at[0], T0);
  assert.equal(other.clock.slept(), 0);
});

test("a primary limit records a gate until the reset and the next call waits", async () => {
  const { scheduler, clock } = setup();
  const reset = T0 + 3 * MINUTE;
  const run = script(outcome("primary", { resource: "core", resetAtMs: reset }), outcome("ok"));
  await scheduler.run({ resource: "core" }, run.execute);
  assert.equal(run.calls.length, 2);
  assert.ok(clock.now() >= reset + SECOND);
});

test("a gate one day ahead is waited out for at most 15 minutes, in slices of 60 seconds", async () => {
  const { scheduler, clock, kv } = setup();
  kv.set("gate:all", T0 + DAY);
  const run = script(outcome("ok"));
  await scheduler.run({}, run.execute);
  assert.equal(run.calls.length, 1);
  assert.ok(clock.now() - T0 <= 15 * MINUTE + SECOND, `waited ${clock.now() - T0} ms`);
  assert.ok(clock.sleeps.length >= 15);
  assert.ok(clock.sleeps.every((ms) => ms <= LIMITS.sliceMs), clock.sleeps.join());
});

test("a hook is not held by a gate: it fails within the hook wait limit and never reaches the network", async () => {
  const { scheduler, clock, kv } = setup();
  kv.set("gate:all", T0 + 5 * MINUTE);
  for (const maxWaitMs of [LIMITS.hookMaxWaitMs, 5 * MINUTE, undefined]) {
    const run = script(outcome("ok"));
    await assert.rejects(scheduler.run({ hook: true, maxWaitMs }, run.execute), (error) => error instanceof RateLimited && error.exitCode === EXIT.notReady && error.untilMs === T0 + 5 * MINUTE);
    assert.equal(run.calls.length, 0);
  }
  assert.ok(clock.slept() <= LIMITS.hookMaxWaitMs);
});

test("a hook that asks for more than the hook wait limit is still held to it, and a short gate is waited out", async () => {
  const { scheduler, clock, kv } = setup();
  kv.set("gate:all", T0 + 2 * LIMITS.hookMaxWaitMs);
  await assert.rejects(scheduler.run({ hook: true, maxWaitMs: 5 * MINUTE }, script(outcome("ok")).execute), RateLimited);
  kv.set("gate:all", T0 + 4 * SECOND);
  const run = script(outcome("ok"));
  await scheduler.run({ hook: true }, run.execute);
  assert.equal(run.calls.length, 1);
  assert.ok(clock.slept() <= LIMITS.hookMaxWaitMs);
});

test("a caller with a short maxWaitMs fails rather than sleeps a gate out", async () => {
  const { scheduler, clock, kv } = setup();
  kv.set("gate:all", T0 + 5 * MINUTE);
  await assert.rejects(scheduler.run({ maxWaitMs: 30 * SECOND }, script(outcome("ok")).execute), (error) => error instanceof RateLimited && error.reason === "gate");
  assert.equal(clock.slept(), 0);
});

test("a write past the burst is refused when it would wait longer than maxWaitMs, and nothing is consumed", async () => {
  const { scheduler, kv } = setup();
  for (let index = 0; index < 46; index += 1) await scheduler.run({ write: true }, script(outcome("ok")).execute);
  const before = kv.get("write:tat");
  await assert.rejects(scheduler.run({ write: true, maxWaitMs: SECOND }, script(outcome("ok")).execute), (error) => error instanceof RateLimited && error.reason === "pace");
  assert.equal(kv.get("write:tat"), before);
});

test("writes are one second apart in the burst, then eight seconds apart; fast keeps one second", async () => {
  const normal = setup();
  for (let index = 0; index < 46; index += 1) await normal.scheduler.run({ write: true }, script(outcome("ok")).execute);
  assert.equal(normal.clock.now() - T0, 48 * SECOND);
  const fast = setup({ fast: true });
  for (let index = 0; index < 100; index += 1) await fast.scheduler.run({ write: true }, script(outcome("ok")).execute);
  assert.equal(fast.clock.now() - T0, 99 * SECOND);
});

test("a corrupt store stops writes with exit 7 while reads continue, and the store is retried after the breaker", async () => {
  let opens = 0;
  const { scheduler, clock } = setup({
    openStore: async () => {
      opens += 1;
      throw new StoreUnavailable("damaged", "the file is damaged");
    },
  });
  const read = script(outcome("ok"));
  assert.equal((await scheduler.run({}, read.execute)).verdict.kind, "ok");
  const write = script(outcome("ok"));
  await assert.rejects(scheduler.run({ write: true }, write.execute), (error) => error instanceof StoreUnavailable && error.exitCode === EXIT.storeUnavailable && error.reason === "damaged");
  assert.equal(write.calls.length, 0);
  assert.equal(opens, 1);
  assert.deepEqual(scheduler.state(), { down: "damaged" });
  clock.advance(LIMITS.breakerMs + 1);
  await scheduler.run({}, script(outcome("ok")).execute);
  assert.equal(opens, 2);
});

test("a read keeps its own gates in memory while the store is down", async () => {
  const { scheduler, clock } = setup({ openStore: async () => Promise.reject(new StoreUnavailable("damaged", "x")) });
  const run = script(outcome("secondary", { retryAfterMs: 5 * SECOND }), outcome("ok"));
  await scheduler.run({}, run.execute);
  assert.equal(run.calls.length, 2);
  assert.ok(clock.slept() >= 5 * SECOND);
});

test("a busy store stops writes only for the moment and says busy, not damaged", async () => {
  const kv = { ...createMemoryKv(), transaction: () => { throw busyError(); } };
  const { scheduler } = setup({ openStore: async () => kv });
  await assert.rejects(scheduler.run({ write: true }, script(outcome("ok")).execute), (error) => error instanceof StoreUnavailable && error.reason === "busy" && error.exitCode === EXIT.storeUnavailable && !/damaged/.test(error.message));
  assert.equal((await scheduler.run({}, script(outcome("ok")).execute)).verdict.kind, "ok");
});

test("a bug that is not a store error is never swallowed", async () => {
  const kv = { ...createMemoryKv(), get: () => { throw new TypeError("bug"); } };
  const { scheduler } = setup({ openStore: async () => kv });
  await assert.rejects(scheduler.run({}, script(outcome("ok")).execute), TypeError);
});

test("a login scheduler makes its folder through the atomic writer and keeps the budget on disk", async (t) => {
  const home = tmpDir(t);
  const atomic = createFsAtomic({ sinks: loadSinks(SINKS_DIR), masker: seededMasker() });
  const scheduler = createLoginScheduler({ home, host: "github.com", login: "alice", atomic });
  t.after(() => scheduler.close());
  assert.equal((await scheduler.run({ write: true }, script(outcome("ok")).execute)).verdict.kind, "ok");
  const folder = join(home, "state", "github.com", "alice");
  assert.ok(existsSync(join(folder, "ratelimit.sqlite")));
  assert.equal(existsSync(join(folder, ".created")), false);
});

test("an existing folder is left alone by the ensurer", async () => {
  const calls = [];
  await directoryEnsurer({ writeKind: async () => calls.push("write"), removeKind: () => calls.push("remove") })(tmpDir({ after: () => {} }));
  assert.deepEqual(calls, []);
});

test("a hook that makes several calls shares one deadline, so the second call cannot wait a second ten seconds", async () => {
  const { scheduler, clock, kv } = setup();
  const deadlineAt = clock.now() + 10 * SECOND;
  kv.set("gate:all", T0 + 6 * SECOND);
  const first = script(outcome("ok"));
  await scheduler.run({ hook: true, deadlineAt }, first.execute);
  assert.equal(first.calls.length, 1);
  kv.set("gate:all", clock.now() + 6 * SECOND);
  const second = script(outcome("ok"));
  await assert.rejects(scheduler.run({ hook: true, deadlineAt }, second.execute), (error) => error instanceof RateLimited && error.reason === "gate");
  assert.equal(second.calls.length, 0);
  assert.ok(clock.now() - T0 <= 10 * SECOND);
});
