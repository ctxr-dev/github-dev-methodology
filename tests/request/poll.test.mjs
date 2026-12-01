import assert from "node:assert/strict";
import { test } from "node:test";
import { pollDelayMs, pollUntil } from "../../plugins/calmer/skills/calmer/scripts/core/request/poll.mjs";
import { createClock } from "./lib/clock.mjs";

const SECONDS = 1000;

test("the delay is 60 seconds plus or minus 15 percent for every draw", () => {
  assert.equal(pollDelayMs(() => 0), 51 * SECONDS);
  assert.equal(pollDelayMs(() => 0.5), 60 * SECONDS);
  assert.equal(pollDelayMs(() => 1), 69 * SECONDS);
  for (const draw of [0.0001, 0.25, 0.75, 0.9999]) {
    const delay = pollDelayMs(() => draw);
    assert.ok(delay >= 51 * SECONDS && delay <= 69 * SECONDS, `${draw} gave ${delay}`);
  }
});

test("a watch that polls 200 times keeps every interval between 51 and 69 seconds and sleeps in short slices", async () => {
  const clock = createClock();
  const ticks = [];
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  await pollUntil({
    tick: async () => {
      ticks.push(clock.now());
      return { done: ticks.length >= 200 };
    },
    sleep: clock.sleep,
    random,
  });
  const gaps = ticks.slice(1).map((at, index) => at - ticks[index]);
  assert.equal(gaps.length, 199);
  assert.ok(gaps.every((gap) => gap >= 51 * SECONDS && gap <= 69 * SECONDS));
  assert.ok(new Set(gaps).size > 50);
  assert.ok(clock.sleeps.every((ms) => ms <= 60 * SECONDS));
});

test("a failing tick stops the loop and a custom done test is honoured", async () => {
  const clock = createClock();
  await assert.rejects(pollUntil({ tick: async () => { throw new RangeError("stop"); }, sleep: clock.sleep }), RangeError);
  assert.equal(clock.sleeps.length, 0);
  let count = 0;
  const result = await pollUntil({ tick: async () => ++count, done: (value) => value === 3, sleep: clock.sleep, random: () => 0.5 });
  assert.equal(result, 3);
});
