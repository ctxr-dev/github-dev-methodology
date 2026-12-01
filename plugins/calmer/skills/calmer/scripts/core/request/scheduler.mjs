import { createBudget } from "./budget.mjs";
import { directoryEnsurer } from "./directory.mjs";
import { RateLimited } from "./errors.mjs";
import { createMemoryKv } from "./kv.mjs";
import { openStore, storePath, toUnavailable } from "./store.mjs";
import { LIMITS, TIMING } from "./timing.mjs";

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createScheduler({ openStore: open, path = null, now = Date.now, sleep = defaultSleep, random = Math.random, timing = TIMING, limits = LIMITS, fast = false }) {
  const fallback = createBudget(createMemoryKv(), timing);
  let kv = null;
  let budget = null;
  let down = null;
  let downUntil = 0;

  function markDown(error) {
    const found = toUnavailable(error, path);
    if (found === null) throw error;
    down = found;
    downUntil = now() + limits.breakerMs;
    kv?.close?.();
    kv = null;
    budget = null;
    return null;
  }

  async function acquire() {
    if (budget !== null) return budget;
    if (down !== null && now() < downUntil) return null;
    try {
      kv = await open();
      budget = createBudget(kv, timing);
      down = null;
      return budget;
    } catch (error) {
      return markDown(error);
    }
  }

  async function through(work, { write = false } = {}) {
    const live = await acquire();
    if (live !== null) {
      try {
        return work(live);
      } catch (error) {
        markDown(error);
      }
    }
    if (write) throw down;
    return work(fallback);
  }

  const remaining = (deadline) => Math.max(0, deadline - now());

  async function waitForGate({ resource, deadline }) {
    for (;;) {
      const at = now();
      const until = await through((b) => {
        if (b.gateUntil(resource, at) > at) b.clipGates(at);
        return b.gateUntil(resource, at);
      });
      const wait = until - at;
      if (wait <= 0) return;
      const left = remaining(deadline);
      if (wait > left) throw new RateLimited(until, { reason: "gate", resource });
      const slice = Math.min(wait, limits.sliceMs);
      const jitter = slice === wait ? slice * limits.gateJitter * random() : 0;
      await sleep(Math.min(slice + jitter, left, limits.sliceMs));
    }
  }

  async function sleepUntil(target) {
    for (let wait = target - now(); wait > 0; wait = target - now()) await sleep(Math.min(wait, limits.sliceMs));
  }

  async function beforeSend(options) {
    for (;;) {
      await waitForGate(options);
      if (!options.write) return;
      const at = now();
      const { slot, granted } = await through((b) => b.reserveWriteSlot(at, options.resource, { fast: options.fast, maxWaitMs: remaining(options.deadline) }), { write: true });
      if (!granted) throw new RateLimited(slot, { reason: "pace", resource: options.resource });
      await sleepUntil(slot);
      if ((await through((b) => b.gateUntil(options.resource, now()))) <= now()) return;
    }
  }

  async function record(options, verdict) {
    const at = now();
    if (verdict.kind === "secondary") await through((b) => b.tripSecondary(at, verdict.retryAfterMs ?? null));
    if (verdict.kind !== "primary") return;
    const reset = Number.isFinite(verdict.resetAtMs) && verdict.resetAtMs > at ? verdict.resetAtMs : at + limits.unknownResetMs;
    await through((b) => b.tripPrimary(verdict.resource ?? options.resource, reset, at));
  }

  async function run(spec, execute) {
    const wait = spec.hook === true ? Math.min(spec.maxWaitMs ?? Infinity, limits.hookMaxWaitMs) : (spec.maxWaitMs ?? Infinity);
    const options = { write: spec.write === true, fast: spec.fast ?? fast, resource: spec.resource ?? "default", deadline: Math.min(now() + wait, spec.deadlineAt ?? Infinity) };
    for (let attempt = 1; ; attempt += 1) {
      await beforeSend(options);
      const outcome = await execute();
      await record(options, outcome.verdict);
      const { kind } = outcome.verdict;
      const limited = kind === "secondary" || kind === "primary";
      const transient = kind === "server" || kind === "transport";
      if (!(limited || (!options.write && transient)) || attempt >= limits.maxAttempts) return { ...outcome, attempts: attempt };
    }
  }

  return Object.freeze({
    run,
    state: () => ({ down: down === null ? null : down.reason }),
    close() {
      kv?.close?.();
      kv = null;
      budget = null;
    },
  });
}

export function createLoginScheduler({ home, host, login, atomic, ...rest }) {
  const path = storePath(home, { host, login });
  return createScheduler({ ...rest, path, openStore: () => openStore(path, { ensureDirectory: directoryEnsurer(atomic) }) });
}
