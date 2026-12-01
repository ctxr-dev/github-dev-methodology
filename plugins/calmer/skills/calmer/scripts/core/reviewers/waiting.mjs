const lineOf = (entry, count, cap) => `reviewer "${entry.name}" already has ${count} reviews waiting, and the limit is ${cap}`;

export function waitingOf(entry, review, settings) {
  const cap = settings.perPersonCap;
  if (entry.kind !== "human" || !Number.isInteger(cap)) return null;
  const count = review.loads?.[String(entry.who).toLowerCase()] ?? 0;
  return count >= cap ? lineOf(entry, count, cap) : null;
}
