import { LIMITS } from "./timing.mjs";

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const pollDelayMs = (random = Math.random, { intervalMs = LIMITS.pollMs, jitter = LIMITS.pollJitter } = {}) => Math.round(intervalMs * (1 + (random() * 2 - 1) * jitter));

export async function pollUntil({ tick, done = (result) => result?.done === true, sleep = defaultSleep, random = Math.random, sliceMs = LIMITS.sliceMs, ...timing }) {
  for (;;) {
    const result = await tick();
    if (done(result)) return result;
    for (let left = pollDelayMs(random, timing); left > 0; left -= Math.min(left, sliceMs)) await sleep(Math.min(left, sliceMs));
  }
}
