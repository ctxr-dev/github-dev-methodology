const DAY = 86400000;
const WEEKEND = Object.freeze([0, 6]);

export function businessMs(from, to) {
  let total = 0;
  let cursor = from;
  while (cursor < to) {
    const next = Math.min(to, Math.floor(cursor / DAY) * DAY + DAY);
    if (!WEEKEND.includes(new Date(cursor).getUTCDay())) total += next - cursor;
    cursor = next;
  }
  return total;
}

export const overOneBusinessDay = (since, now) => businessMs(Date.parse(since), typeof now === "number" ? now : Date.parse(now)) > DAY;
