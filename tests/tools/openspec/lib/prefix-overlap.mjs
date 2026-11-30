import { overlapPath } from "./path-prefix.mjs";

const joinsChanges = ({ from, to }, a, b) => (from === a && to === b) || (from === b && to === a);

function needsTransitively(changes, start, target) {
  const seen = new Set();
  const pending = [start];
  while (pending.length > 0) {
    for (const need of changes.get(pending.pop())?.needs ?? []) {
      if (need === target) return true;
      if (!seen.has(need)) {
        seen.add(need);
        pending.push(need);
      }
    }
  }
  return false;
}

function overlapsBetween(a, b) {
  const overlaps = new Map();
  for (const first of a.prefixes) {
    for (const second of b.prefixes) {
      const path = overlapPath(first, second);
      if (path !== null && !overlaps.has(path)) overlaps.set(path, [first, second]);
    }
  }
  return overlaps;
}

function pairsOf(items) {
  return items.flatMap((first, index) => items.slice(index + 1).map((second) => [first, second]));
}

function handoffOrderFinding({ path, from, to, after }) {
  return `handoff of ${path} from ${from} to ${to}: ${to} does not need ${after}, so it may edit the path before ${after} is archived`;
}

export function overlapFindings({ changes, lists }) {
  const sorted = [...changes.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  const findings = [];
  const orderChecked = new Set();
  for (const [a, b] of pairsOf(sorted)) {
    for (const [path, [first, second]] of overlapsBetween(a, b)) {
      const handoff = lists.handoff.find((entry) => entry.path === path && joinsChanges(entry, a.id, b.id));
      if (!handoff) {
        findings.push(`${a.id} lists "${first}" and ${b.id} lists "${second}", which overlap at ${path}, and no handoff names that path`);
      } else if (!orderChecked.has(handoff)) {
        orderChecked.add(handoff);
        if (!needsTransitively(changes, handoff.to, handoff.after)) findings.push(handoffOrderFinding(handoff));
      }
    }
  }
  return findings;
}
