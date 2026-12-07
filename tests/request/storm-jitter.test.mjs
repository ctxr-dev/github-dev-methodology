import assert from "node:assert/strict";
import { test } from "node:test";
import { createBudget } from "../../plugins/calmer/skills/calmer/scripts/core/request/budget.mjs";
import { createMemoryKv } from "../../plugins/calmer/skills/calmer/scripts/core/request/kv.mjs";
import { LIMITS } from "../../plugins/calmer/skills/calmer/scripts/core/request/timing.mjs";
import { T0 } from "./lib/clock.mjs";
import { STORM_TIMING } from "./lib/storm-timing.mjs";

const WORKERS = 4;
const PER_WORKER = 60;
const LOCK_WAIT_MS = 800;
const STALE_EVERY = 5;

function stormWithStaleReads() {
  const budget = createBudget(createMemoryKv(), STORM_TIMING);
  const clocks = Array.from({ length: WORKERS }, () => T0);
  const done = Array.from({ length: WORKERS }, () => 0);
  const slots = [];
  for (let turn = 0; turn < WORKERS * PER_WORKER; turn += 1) {
    const worker = clocks.findIndex((clock, at) => done[at] < PER_WORKER && clock === Math.min(...clocks.filter((_, other) => done[other] < PER_WORKER)));
    done[worker] += 1;
    const stale = done[worker] % STALE_EVERY === 0;
    const { slot } = budget.reserveWriteSlot(stale ? clocks[worker] - LOCK_WAIT_MS : clocks[worker], "core");
    slots.push(slot);
    clocks[worker] = slot;
  }
  return slots.sort((a, b) => a - b);
}

function limiterLeadMs(timing) {
  return (timing.burst - 1 + timing.leadSustainedSteps) * timing.sustainedMs;
}

test("a worker whose clock reading is stale by a long lock wait cannot make the shared writes break the sustained rate", () => {
  const slots = stormWithStaleReads();
  assert.equal(slots.length, WORKERS * PER_WORKER);
  assert.equal(new Set(slots).size, slots.length);
  for (let from = 0; from < slots.length; from += 1) {
    for (let to = from + STORM_TIMING.burst; to < slots.length; to += 1) {
      const needed = (to - from - (STORM_TIMING.burst - 1)) * STORM_TIMING.sustainedMs;
      assert.ok(slots[to] - slots[from] >= needed, `slots ${from} and ${to} break the sustained rate`);
    }
  }
});

test("the down-scaled storm timing keeps a lead window longer than the longest lock wait the store allows", () => {
  assert.ok(limiterLeadMs(STORM_TIMING) > 2 * LIMITS.busyTimeoutMs, `lead window is only ${limiterLeadMs(STORM_TIMING)} ms`);
});
