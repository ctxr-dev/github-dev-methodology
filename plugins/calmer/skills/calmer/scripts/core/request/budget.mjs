import { TIMING } from "./timing.mjs";

export function createBudget(kv, timing = TIMING) {
  const toleranceMs = (timing.burst - 1) * timing.sustainedMs;
  const horizonMs = timing.leadSustainedSteps * timing.sustainedMs;
  const maxLeadMs = toleranceMs + horizonMs;
  const capOf = (key) => (key === "gate:all" ? timing.secondaryCapMs : timing.primaryCapMs);
  const put = (key, value) => kv.set(key, Math.round(value));
  const clipped = (key, now) => Math.min(kv.get(key), now + capOf(key));
  const gateFor = (resource, now) => Math.max(clipped("gate:all", now), clipped(`gate:${resource}`, now));
  const recentStrikes = (now) => (now - kv.get("strike:at") < timing.strikeDecayMs ? kv.get("strike:n") : 0);
  const tooFar = (key, now) => kv.get(key) > now + capOf(key);

  function clipGates(now) {
    if (!kv.keys("gate:").some((key) => tooFar(key, now))) return 0;
    return kv.transaction(() => {
      const far = kv.keys("gate:").filter((key) => tooFar(key, now));
      for (const key of far) put(key, now + capOf(key));
      return far.length;
    });
  }

  function reserveWriteSlot(now, resource, { fast = false, maxWaitMs = Infinity } = {}) {
    return kv.transaction(() => {
      const last = kv.get("write:last");
      const lastStart = last > now + horizonMs + timing.staleMarginMs ? 0 : last;
      const arrival = Math.min(kv.get("write:tat"), now + maxLeadMs);
      const spacing = timing.spacingMs * 2 ** Math.min(timing.maxSpacingShift, recentStrikes(now));
      const credit = fast ? 0 : arrival - toleranceMs;
      const paced = Math.max(lastStart + spacing, credit);
      const slot = Math.max(now, gateFor(resource, now), paced);
      if (paced - now > horizonMs || slot - now > maxWaitMs) return { slot, granted: false };
      put("write:last", slot);
      put("write:tat", Math.max(slot, arrival) + timing.sustainedMs);
      return { slot, granted: true };
    });
  }

  function tripPrimary(resource, resetMs, now) {
    kv.transaction(() => {
      const key = `gate:${resource}`;
      const ceiling = now + timing.primaryCapMs;
      put(key, Math.max(Math.min(kv.get(key), ceiling), Math.min(resetMs + timing.resetGraceMs, ceiling)));
    });
  }

  function tripSecondary(now, retryAfterMs = null) {
    kv.transaction(() => {
      const gate = clipped("gate:all", now);
      const strikes = now < gate ? Math.max(1, recentStrikes(now)) : recentStrikes(now) + 1;
      const escalated = strikes === 1 ? 0 : timing.baseBackoffMs * 2 ** (strikes - 1);
      const wait = Math.min(timing.maxBackoffMs, Math.max(retryAfterMs || timing.baseBackoffMs, escalated));
      if (now >= gate) {
        put("strike:n", strikes);
        put("strike:at", now);
      }
      put("gate:all", Math.max(gate, now + wait));
    });
  }

  return Object.freeze({ gateUntil: gateFor, clipGates, reserveWriteSlot, tripPrimary, tripSecondary });
}
