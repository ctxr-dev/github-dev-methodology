const DAY_MS = 24 * 60 * 60 * 1000;
const LOWERED = "ask";

export const lockRowIds = (rows, client) => new Set(rows.filter((found) => found.lock === true && (found.client === undefined || found.client === client)).map((found) => found.id));

function hasBrokenLock(state, ids) {
  return Object.values(state.groups).some((group) => group.status !== "resolved" && Object.entries(group.rows).some(([id, found]) => found.severity === "broken" && ids.has(id)));
}

export function capAuthority({ authority, loaded, rows, client }) {
  if (authority !== "scoped") return authority;
  if (loaded.status !== "ok") return LOWERED;
  return hasBrokenLock(loaded.state, lockRowIds(rows, client)) ? LOWERED : authority;
}

export function sessionCheckDue(loaded, now) {
  if (loaded.status !== "ok") return true;
  const elapsed = Date.parse(now) - Date.parse(loaded.state.session_checked_at);
  return !Number.isFinite(elapsed) || elapsed < 0 || elapsed >= DAY_MS;
}
