import assert from "node:assert/strict";
import { test } from "node:test";
import { createBudget } from "../../plugins/calmer/skills/calmer/scripts/core/request/budget.mjs";
import { createMemoryKv } from "../../plugins/calmer/skills/calmer/scripts/core/request/kv.mjs";
import { LIMITS, TIMING } from "../../plugins/calmer/skills/calmer/scripts/core/request/timing.mjs";
import { DAY, MINUTE, SECOND, T0 } from "./lib/clock.mjs";

function fresh(timing = TIMING) {
  const kv = createMemoryKv();
  return { kv, budget: createBudget(kv, timing) };
}

function reserveAtOnce(budget, count, options) {
  return Array.from({ length: count }, () => budget.reserveWriteSlot(T0, "core", options).slot);
}

function reserveWaiting(budget, count, options) {
  const slots = [];
  let now = T0;
  for (let index = 0; index < count; index += 1) {
    const { slot } = budget.reserveWriteSlot(now, "core", options);
    slots.push(slot);
    now = slot;
  }
  return slots;
}

test("the spec numbers are the defaults", () => {
  assert.equal(TIMING.burst, 40);
  assert.equal(TIMING.sustainedMs, 8 * SECOND);
  assert.equal(TIMING.spacingMs, SECOND);
  assert.equal(TIMING.secondaryCapMs, 15 * MINUTE);
  assert.equal(TIMING.primaryCapMs, 65 * MINUTE);
  assert.throws(() => {
    TIMING.burst = 1;
  }, TypeError);
});

test("the hook wait and the store busy timeout are ceilings sized for a slow machine", () => {
  assert.equal(LIMITS.hookMaxWaitMs, 30 * SECOND);
  assert.equal(LIMITS.busyTimeoutMs, 30 * SECOND);
  assert.throws(() => {
    LIMITS.hookMaxWaitMs = 1;
  }, TypeError);
});

test("a secondary trip blocks every resource and a primary trip only its own until reset plus one second", () => {
  const { budget } = fresh();
  budget.tripSecondary(T0, null);
  assert.equal(budget.gateUntil("core", T0), T0 + MINUTE);
  assert.equal(budget.gateUntil("graphql", T0), T0 + MINUTE);
  const other = fresh().budget;
  other.tripPrimary("core", T0 + 2 * MINUTE, T0);
  assert.equal(other.gateUntil("core", T0), T0 + 2 * MINUTE + SECOND);
  assert.ok(other.gateUntil("graphql", T0) <= T0);
});

test("a gate one day ahead is read as at most 15 minutes ahead for a secondary limit and 65 for a primary one", () => {
  const secondary = fresh();
  secondary.kv.set("gate:all", T0 + DAY);
  assert.equal(secondary.budget.gateUntil("core", T0), T0 + 15 * MINUTE);
  const primary = fresh();
  primary.kv.set("gate:core", T0 + DAY);
  assert.equal(primary.budget.gateUntil("core", T0), T0 + 65 * MINUTE);
  assert.ok(primary.budget.gateUntil("graphql", T0) <= T0);
});

test("a far gate that is repaired expires, while the unrepaired clipped view moves with the clock", () => {
  const { kv, budget } = fresh();
  kv.set("gate:all", T0 + 40 * DAY);
  assert.equal(budget.gateUntil("core", T0 + 10 * MINUTE), T0 + 25 * MINUTE);
  assert.equal(budget.clipGates(T0), 1);
  assert.equal(kv.get("gate:all"), T0 + 15 * MINUTE);
  assert.ok(budget.gateUntil("core", T0 + 15 * MINUTE + 1) <= T0 + 15 * MINUTE + 1);
  assert.equal(budget.clipGates(T0), 0);
});

test("clipping repairs every stored gate that is too far and leaves the others alone", () => {
  const { kv, budget } = fresh();
  kv.set("gate:all", T0 + 5 * MINUTE);
  kv.set("gate:core", T0 + 10 * DAY);
  kv.set("gate:graphql", T0 + 30 * MINUTE);
  assert.equal(budget.clipGates(T0), 1);
  assert.equal(kv.get("gate:all"), T0 + 5 * MINUTE);
  assert.equal(kv.get("gate:core"), T0 + 65 * MINUTE);
  assert.equal(kv.get("gate:graphql"), T0 + 30 * MINUTE);
});

test("a poisoned reset or retry-after cannot set a gate beyond the caps", () => {
  const primary = fresh();
  primary.budget.tripPrimary("core", T0 + 10 * DAY, T0);
  assert.equal(primary.kv.get("gate:core"), T0 + 65 * MINUTE);
  const secondary = fresh();
  secondary.budget.tripSecondary(T0, 3 * 60 * MINUTE);
  assert.equal(secondary.kv.get("gate:all"), T0 + 15 * MINUTE);
});

test("a trip over a poisoned stored gate repairs it instead of keeping it", () => {
  const { kv, budget } = fresh();
  kv.set("gate:all", T0 + 40 * DAY);
  budget.tripSecondary(T0, null);
  assert.ok(kv.get("gate:all") <= T0 + 15 * MINUTE);
  const primary = fresh();
  primary.kv.set("gate:core", T0 + 40 * DAY);
  primary.budget.tripPrimary("core", T0 + MINUTE, T0);
  assert.ok(primary.kv.get("gate:core") <= T0 + 65 * MINUTE);
});

test("the gate ladder runs 60 s, 120 s, 240 s, 480 s and then stops at 15 minutes", () => {
  const { kv, budget } = fresh();
  let now = T0;
  const waits = [];
  for (let episode = 0; episode < 6; episode += 1) {
    budget.tripSecondary(now, null);
    waits.push(kv.get("gate:all") - now);
    now = kv.get("gate:all") + SECOND;
  }
  assert.deepEqual(waits, [60, 120, 240, 480, 900, 900].map((seconds) => seconds * SECOND));
});

test("a rejection that arrives while the gate is active is the same episode", () => {
  const { kv, budget } = fresh();
  budget.tripSecondary(T0, null);
  budget.tripSecondary(T0 + 10 * SECOND, null);
  assert.equal(kv.get("strike:n"), 1);
  assert.equal(kv.get("gate:all"), T0 + 70 * SECOND);
});

test("a retry-after longer than the ladder step wins and strikes decay after 30 minutes", () => {
  const { kv, budget } = fresh();
  budget.tripSecondary(T0, 5 * MINUTE);
  assert.equal(kv.get("gate:all"), T0 + 5 * MINUTE);
  const later = T0 + 31 * MINUTE;
  budget.tripSecondary(later, null);
  assert.equal(kv.get("strike:n"), 1);
  assert.equal(kv.get("gate:all") - later, MINUTE);
});

test("a fractional retry-after is stored as a whole number of milliseconds", () => {
  const { kv, budget } = fresh();
  budget.tripSecondary(T0, 61_500.4);
  assert.ok(Number.isInteger(kv.get("gate:all")));
  assert.equal(budget.gateUntil("core", T0), T0 + 61_500);
});

test("with no minimum spacing the burst ends at 40: 40 pass at once and the 41st waits 8 seconds", () => {
  const { budget } = fresh({ ...TIMING, spacingMs: 0 });
  const slots = reserveAtOnce(budget, 42);
  assert.deepEqual(slots.slice(0, 40), Array(40).fill(T0));
  assert.equal(slots[40], T0 + 8 * SECOND);
  assert.equal(slots[41], T0 + 16 * SECOND);
});

test("at the default spacing writes are one second apart in the burst and then eight seconds apart", () => {
  const { budget } = fresh();
  const slots = reserveAtOnce(budget, 48);
  assert.deepEqual(slots.slice(0, 45), Array.from({ length: 45 }, (_, index) => T0 + index * SECOND));
  assert.deepEqual(slots.slice(45), [48, 56, 64].map((seconds) => T0 + seconds * SECOND));
});

test("fast spaces every write by one second and never by eight", () => {
  const { budget } = fresh();
  const slots = reserveWaiting(budget, 120, { fast: true });
  assert.deepEqual(slots, Array.from({ length: 120 }, (_, index) => T0 + index * SECOND));
});

test("a fast run still moves the credit, so the next normal writer pays for it", () => {
  const { budget } = fresh();
  const fast = reserveWaiting(budget, 100, { fast: true });
  const now = fast.at(-1);
  const next = budget.reserveWriteSlot(now, "core").slot;
  assert.equal(next, now + 32 * TIMING.sustainedMs);
});

test("a write that would wait longer than maxWaitMs is refused and consumes nothing", () => {
  const { kv, budget } = fresh();
  reserveAtOnce(budget, 50);
  const before = { last: kv.get("write:last"), tat: kv.get("write:tat") };
  const refused = budget.reserveWriteSlot(T0, "core", { maxWaitMs: 5 * SECOND });
  assert.equal(refused.granted, false);
  assert.ok(refused.slot - T0 > 5 * SECOND);
  assert.deepEqual({ last: kv.get("write:last"), tat: kv.get("write:tat") }, before);
  assert.equal(budget.reserveWriteSlot(T0, "core", { maxWaitMs: 120 * SECOND }).granted, true);
});

test("a gate pushes a write slot past the gate", () => {
  const { budget } = fresh();
  budget.tripSecondary(T0, null);
  assert.equal(budget.reserveWriteSlot(T0, "core").slot, T0 + MINUTE);
});

test("strikes double the spacing up to eight times", () => {
  const { kv, budget } = fresh();
  kv.set("strike:n", 3);
  kv.set("strike:at", T0);
  const [first, second] = reserveAtOnce(budget, 2);
  assert.equal(second - first, 8 * SECOND);
  kv.set("strike:n", 1);
  const third = budget.reserveWriteSlot(T0, "core").slot;
  assert.equal(third - second, 2 * SECOND);
  kv.set("strike:n", 9);
  const fourth = budget.reserveWriteSlot(T0, "core").slot;
  assert.equal(fourth - third, 8 * SECOND);
});

test("a clock that jumped back cannot hold writers for more than about five minutes", () => {
  const { kv, budget } = fresh();
  kv.set("write:tat", T0 + 10 * DAY);
  kv.set("write:last", T0 + 10 * DAY);
  const { slot } = budget.reserveWriteSlot(T0, "core");
  assert.ok(slot - T0 <= 5 * MINUTE, `waited ${slot - T0} ms`);
  assert.ok(kv.get("write:last") <= T0 + 5 * MINUTE);
});

test("a clock that jumped forward gives at most the burst, never a longer free run", () => {
  const { budget } = fresh();
  const first = reserveWaiting(budget, 60);
  const jumped = first.at(-1) + 3 * DAY;
  const after = [];
  let now = jumped;
  for (let index = 0; index < 120; index += 1) {
    const { slot } = budget.reserveWriteSlot(now, "core");
    after.push(slot);
    now = slot;
  }
  const window = after.filter((slot) => slot - jumped < 60 * SECOND).length;
  assert.ok(window <= TIMING.burst + 60 / 8 + 1, `${window} writes in one minute`);
});

test("four virtual processes never exceed the burst plus the sustained rate in any window and never share a slot", () => {
  const { budget } = fresh();
  const clocks = [T0, T0 + 3, T0 + 7, T0 + 11];
  const slots = [];
  let seed = 12345;
  const jitter = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % 400;
  };
  for (let step = 0; step < 400; step += 1) {
    const who = clocks.indexOf(Math.min(...clocks));
    const { slot } = budget.reserveWriteSlot(clocks[who], "core");
    slots.push(slot);
    clocks[who] = slot + jitter();
  }
  slots.sort((a, b) => a - b);
  for (let at = 1; at < slots.length; at += 1) assert.ok(slots[at] - slots[at - 1] >= TIMING.spacingMs, `slots ${at - 1} and ${at} are too close`);
  for (let from = 0; from < slots.length; from += 1) {
    for (let to = from + 1; to < slots.length; to += 1) {
      const needed = (to - from - (TIMING.burst - 1)) * TIMING.sustainedMs;
      assert.ok(slots[to] - slots[from] >= needed, `slots ${from} and ${to} break the sustained rate`);
    }
  }
});
