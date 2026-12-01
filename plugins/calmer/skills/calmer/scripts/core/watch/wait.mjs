const DAY = 86_400_000;
const HOUR = 3_600_000;
const MINUTE = 60_000;

export function businessDays(sinceMs, nowMs) {
  let total = 0;
  let cursor = sinceMs;
  while (cursor < nowMs) {
    const day = new Date(cursor);
    const end = Math.min(nowMs, Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + 1));
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) total += (end - cursor) / DAY;
    cursor = end;
  }
  return total;
}

function span(elapsed) {
  if (elapsed >= DAY) return `${(elapsed / DAY).toFixed(1)} days`;
  if (elapsed >= HOUR) return `${(elapsed / HOUR).toFixed(1)} hours`;
  return `${Math.max(1, Math.round(elapsed / MINUTE))} minutes`;
}

export function waitOf({ since, now, who }) {
  const sinceMs = Date.parse(since);
  const elapsed = Math.max(0, now - sinceMs);
  const names = who.map((person) => person.login).join(", ");
  return { text: `waiting ${span(elapsed)} on ${names}`, highlight: businessDays(sinceMs, now) > 1 };
}
