import assert from "node:assert/strict";
import { test } from "node:test";
import { createBudget } from "../../plugins/calmer/skills/calmer/scripts/core/request/budget.mjs";
import { createMemoryKv } from "../../plugins/calmer/skills/calmer/scripts/core/request/kv.mjs";
import { TIMING } from "../../plugins/calmer/skills/calmer/scripts/core/request/timing.mjs";
import { DAY, SECOND, T0 } from "./lib/clock.mjs";

const HORIZON_MS = 256 * SECOND;
const STALE_MS = 30 * SECOND;

function fresh(timing = TIMING) {
  const kv = createMemoryKv();
  return { kv, budget: createBudget(kv, timing) };
}

function reserveAll(budget, count, options, now = T0) {
  return Array.from({ length: count }, () => budget.reserveWriteSlot(now, "core", options));
}

const grantedSlots = (results) => results.filter((result) => result.granted).map((result) => result.slot);

function assertSpaced(slots, spacingMs) {
  for (let at = 1; at < slots.length; at += 1) assert.ok(slots[at] - slots[at - 1] >= spacingMs, `granted slots ${at - 1} and ${at} are ${slots[at] - slots[at - 1]} ms apart`);
}

test("R5-OU-35: 150 reservations at one instant never share a slot, never leave the horizon and the rest are refused", () => {
  const { budget } = fresh();
  const results = reserveAll(budget, 150);
  const granted = grantedSlots(results);
  assertSpaced(granted, TIMING.spacingMs);
  assert.ok(granted.length > 60 && granted.length < 150, `${granted.length} granted`);
  assert.ok(granted.at(-1) - T0 <= HORIZON_MS, `last granted slot is ${granted.at(-1) - T0} ms ahead`);
  for (const refused of results.filter((result) => !result.granted)) assert.ok(refused.slot - T0 > HORIZON_MS, `refused slot ${refused.slot - T0}`);
});

test("R5-OU-35: the granted slots of a herd still obey the sustained rate after the burst", () => {
  const { budget } = fresh();
  const granted = grantedSlots(reserveAll(budget, 150));
  for (let to = TIMING.burst; to < granted.length; to += 1) assert.ok(granted[to] - granted[0] >= (to - (TIMING.burst - 1)) * TIMING.sustainedMs, `slot ${to} breaks the sustained rate`);
});

test("R5-OU-35: a fast herd keeps one second between slots until the horizon and refuses the rest", () => {
  const { budget } = fresh();
  const results = reserveAll(budget, 400, { fast: true });
  const granted = grantedSlots(results);
  assertSpaced(granted, TIMING.spacingMs);
  assert.ok(granted.at(-1) - T0 <= HORIZON_MS);
  assert.ok(granted.length < 400);
  assert.equal(results.at(-1).granted, false);
});

test("R5-OU-35: a refusal consumes nothing and the queue drains as time passes", () => {
  const { kv, budget } = fresh();
  reserveAll(budget, 150);
  const before = { last: kv.get("write:last"), tat: kv.get("write:tat") };
  assert.equal(budget.reserveWriteSlot(T0, "core").granted, false);
  assert.deepEqual({ last: kv.get("write:last"), tat: kv.get("write:tat") }, before);
  const later = budget.reserveWriteSlot(T0 + 60 * SECOND, "core");
  assert.equal(later.granted, true);
  assert.ok(later.slot > before.last);
});

test("R5-OU-35: a reader whose clock is one lock wait behind the writer never shares a slot with it", () => {
  const { budget } = fresh();
  const slots = [];
  for (let step = 0; step < 120; step += 1) {
    const result = budget.reserveWriteSlot(step % 2 === 0 ? T0 : T0 - STALE_MS, "core");
    if (result.granted) slots.push(result.slot);
  }
  slots.sort((a, b) => a - b);
  assertSpaced(slots, TIMING.spacingMs);
});

test("R5-OU-35: a store whose last slot and next slot are days ahead heals, grants within the horizon and then keeps the spacing", () => {
  const { kv, budget } = fresh();
  kv.set("write:tat", T0 + 10 * DAY);
  kv.set("write:last", T0 + 10 * DAY);
  const results = reserveAll(budget, 6);
  assert.equal(results[0].granted, true);
  assert.ok(results[0].slot - T0 <= HORIZON_MS);
  assert.ok(kv.get("write:last") <= T0 + HORIZON_MS);
  assertSpaced(grantedSlots(results), TIMING.spacingMs);
});

test("R5-OU-31: a strike keeps the doubled spacing under --fast, and with no strike --fast is a flat second", () => {
  for (const [strikes, expected] of [[0, 1], [1, 2], [2, 4], [3, 8], [9, 8]]) {
    const { kv, budget } = fresh();
    kv.set("strike:n", strikes);
    kv.set("strike:at", T0);
    const slots = grantedSlots(reserveAll(budget, 5, { fast: true }));
    assert.deepEqual(slots.slice(1).map((slot, at) => slot - slots[at]), Array(4).fill(expected * SECOND), `${strikes} strikes`);
  }
});

test("R5-OU-31: the strikes of a run more than 30 minutes ago no longer slow --fast", () => {
  const { kv, budget } = fresh();
  kv.set("strike:n", 3);
  kv.set("strike:at", T0 - 31 * 60 * SECOND);
  const slots = grantedSlots(reserveAll(budget, 4, { fast: true }));
  assert.deepEqual(slots.slice(1).map((slot, at) => slot - slots[at]), Array(3).fill(SECOND));
});
