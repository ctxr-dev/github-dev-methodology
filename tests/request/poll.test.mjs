import assert from "node:assert/strict";
import { test } from "node:test";
import { pollDelayMs } from "../../plugins/calmer/skills/calmer/scripts/core/request/poll.mjs";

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

test("200 seeded delays stay between 51 and 69 seconds and are not all the same", () => {
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const delays = Array.from({ length: 200 }, () => pollDelayMs(random));
  assert.ok(delays.every((delay) => delay >= 51 * SECONDS && delay <= 69 * SECONDS));
  assert.ok(new Set(delays).size > 50);
});
