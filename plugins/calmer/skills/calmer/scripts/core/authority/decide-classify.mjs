import { lockHits } from "./lock-classify.mjs";
import { pushesToDefault } from "./lock-facts.mjs";
import { ACTIONS } from "./lock-reasons.mjs";

const ownsHit = (hit, unit) => hit.unit === undefined || hit.unit === null || hit.unit === unit.id;

async function lockKeysOf(unit, context) {
  const hits = lockHits(unit, context);
  const keys = new Set(hits.map((entry) => ACTIONS[entry.action].key));
  for (const entry of hits) {
    if (entry.action === "push" && (await pushesToDefault(entry, context))) keys.add("merge");
  }
  return [...keys];
}

export function classifier(context, protectedHits) {
  const cache = new Map();
  return (unit) => {
    if (!cache.has(unit.id)) {
      const protectedPath = protectedHits.some((hit) => ownsHit(hit, unit));
      cache.set(unit.id, lockKeysOf(unit, context).then((locks) => ({ locks, protectedPath })));
    }
    return cache.get(unit.id);
  };
}
