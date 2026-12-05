import { LIMITS } from "./timing.mjs";

export const pollDelayMs = (random = Math.random, { intervalMs = LIMITS.pollMs, jitter = LIMITS.pollJitter } = {}) => Math.round(intervalMs * (1 + (random() * 2 - 1) * jitter));
