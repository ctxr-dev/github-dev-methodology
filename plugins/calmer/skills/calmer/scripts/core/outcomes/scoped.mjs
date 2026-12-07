export const SCOPE_DEFAULTS = Object.freeze({ authors: Object.freeze(["dependabot[bot]", "renovate[bot]"]), waitDays: 14, updates: Object.freeze(["patch", "minor"]) });

const DAY = 86400000;

export function scopedFacts({ snapshot, authority, policy, now }) {
  if (authority !== "scoped") return { holds: false, waiting: false };
  const scope = { ...SCOPE_DEFAULTS, ...(policy?.scoped ?? {}) };
  const author = snapshot.author;
  const botAuthor = (author?.kind === "bot" || author?.kind === "app") && scope.authors.includes(author.login);
  const smallUpdate = scope.updates.includes(policy?.scoped?.update);
  const succeeded = (snapshot.checks ?? []).some((row) => row.required && row.state === "completed" && row.result === "success");
  if (!botAuthor || !smallUpdate || !succeeded) return { holds: false, waiting: false };
  const pushed = Date.parse(snapshot.review?.pushRecordedAt ?? "");
  return Number.isFinite(pushed) && now - pushed >= scope.waitDays * DAY ? { holds: true, waiting: false } : { holds: false, waiting: true };
}
