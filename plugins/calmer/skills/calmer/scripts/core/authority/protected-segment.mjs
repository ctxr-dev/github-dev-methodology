import { askHit, denyHit } from "./protected-reasons.mjs";
import { hasVerb, isReader, matchedEntries } from "./protected-view.mjs";
import { writeTargets } from "./protected-write.mjs";

const NEVER_WRITTEN = new Set(["sentinel", "switch-file"]);

export const isExactMatch = (match) => NEVER_WRITTEN.has(match.id) || (match.id === "calmer-home" && match.how === "root");
const isDeniedWrite = (match, item) => isExactMatch(match) || match.id === "home-ancestors" || (match.id === "state-folder" && item.removes);
const isRootRemoval = (match, item) => match.id === "worktrees-root" && item.removes;
export const matchIds = (matches) => matches.map((match) => match.id);

export function writeHits(view, unit) {
  const found = writeTargets(view);
  if (!found.writes) return [];
  const hits = [];
  for (const item of found.judged) {
    for (const entry of view.entries.get(item.word) ?? []) {
      if (entry.target.kind === "unresolved") {
        if (item.operand) hits.push(askHit("write-argument-unresolved", unit.id));
        continue;
      }
      for (const match of entry.matches) {
        if (match.how === "ancestor" && !item.whole) continue;
        if (isRootRemoval(match, item)) {
          hits.push(denyHit("worktrees-root-removal", unit.id, [match.id]));
          continue;
        }
        hits.push(isDeniedWrite(match, item) ? denyHit("sentinel-home-write", unit.id, [match.id]) : askHit("policy-files", unit.id, [match.id]));
      }
    }
  }
  return hits;
}

const CREATORS = new Set(["touch", "mkdir"]);
const isUnexpanded = (entry) => entry.target.kind === "unresolved" && entry.target.why === "braces";
const hasUnexpandedWord = (view) => [...view.entries.values()].some((list) => list.some(isUnexpanded));

export function anyVerbHits(view, unit, readers) {
  if (isReader(view, readers)) return [];
  const ids = matchedEntries(view).flatMap((entry) => matchIds(entry.matches));
  if (ids.length > 0) return [askHit("protected-any-verb", unit.id, ids)];
  return CREATORS.has(view.eff.name) && hasUnexpandedWord(view) ? [askHit("write-argument-unresolved", unit.id)] : [];
}

export function segmentHits(view, unit, readers) {
  const writes = writeHits(view, unit);
  return writes.length > 0 ? writes : anyVerbHits(view, unit, readers);
}

export function exactHits(views, unit, readers) {
  if (!views.some((view) => hasVerb(view) && !isReader(view, readers))) return [];
  const ids = views.flatMap(matchedEntries).flatMap((entry) => entry.matches.filter(isExactMatch).map((match) => match.id));
  return ids.length === 0 ? [] : [denyHit("sentinel-home-write", unit.id, ids)];
}
