import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";

export const WORLD_VERSION = 1;
const LOCK_STALE_MS = 30_000;
const LOCK_POLL_MS = 5;
const DEFAULT_WAIT_MS = 10_000;
const DEFAULT_CLOCK = Object.freeze({ now: "2026-01-01T00:00:00.000Z", stepSeconds: 1 });
const DEFAULT_LIMIT = 5000;
const SEARCH_LIMIT = 30;
const RATE_WINDOW_SECONDS = 3600;

export function emptyWorld(overrides = {}) {
  return { v: WORLD_VERSION, host: "github.com", clock: { ...DEFAULT_CLOCK }, seq: 0, calls: 0, faults: [], ...overrides };
}

export function rateOf(world, resource) {
  world.rate ??= {};
  world.rate[resource] ??= {
    limit: resource === "search" ? SEARCH_LIMIT : DEFAULT_LIMIT,
    remaining: resource === "search" ? SEARCH_LIMIT : DEFAULT_LIMIT,
    reset: Math.floor(Date.parse(world.clock.now) / 1000) + RATE_WINDOW_SECONDS,
  };
  return world.rate[resource];
}

export const nextId = (world) => {
  world.seq += 1;
  return world.seq;
};

export function clock(world) {
  return {
    now: () => world.clock.now,
    tick() {
      world.clock.now = new Date(Date.parse(world.clock.now) + world.clock.stepSeconds * 1000).toISOString();
      return world.clock.now;
    },
  };
}

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const ageOf = (path) => {
  try {
    return Date.now() - statSync(path).mtimeMs;
  } catch {
    return 0;
  }
};

function acquire(lock, waitMs) {
  const deadline = Date.now() + waitMs;
  for (;;) {
    try {
      mkdirSync(lock);
      return;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      if (ageOf(lock) > LOCK_STALE_MS) rmSync(lock, { recursive: true, force: true });
      else if (Date.now() > deadline) throw new Error(`fake gh: could not lock ${lock}`);
      else sleep(LOCK_POLL_MS);
    }
  }
}

function load(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return emptyWorld();
    throw error;
  }
}

function save(path, world) {
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(world, null, 2)}\n`);
  renameSync(temp, path);
}

export function withWorld(path, change, { waitMs = DEFAULT_WAIT_MS } = {}) {
  const lock = `${path}.lock`;
  acquire(lock, waitMs);
  try {
    const world = load(path);
    const before = JSON.stringify(world);
    const result = change(world);
    if (JSON.stringify(world) !== before) save(path, world);
    return result;
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}
