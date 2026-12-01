export const MAX_COUNT = 52;
const MAX_DAYS = 366;
const DAY_MS = 86400000;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TITLE_NUMBER = /^Iteration (\d{1,4})$/;
const TITLE_SHOWN = 60;

const refuse = (reason) => ({ ok: false, reason });
const isoOf = (time) => new Date(time).toISOString().slice(0, 10);
const validLength = (value) => Number.isInteger(value) && value >= 1 && value <= MAX_DAYS;

function dayOf(text) {
  const found = DATE.exec(typeof text === "string" ? text : "");
  if (found === null) return null;
  const time = Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3]));
  return isoOf(time) === text ? time : null;
}

function readSlots(list, label) {
  if (!Array.isArray(list)) return { problem: `the ${label} are not readable` };
  const slots = [];
  for (const item of list) {
    const start = dayOf(item?.startDate);
    if (start === null || !validLength(item?.duration) || typeof item?.title !== "string") {
      return { problem: `the iteration ${JSON.stringify(String(item?.title ?? "").slice(0, TITLE_SHOWN))} has no valid start date or length` };
    }
    slots.push({ title: item.title, startDate: item.startDate, duration: item.duration, start });
  }
  return { slots };
}

const endOf = (slot) => slot.start + slot.duration * DAY_MS;
const written = ({ title, startDate, duration }) => ({ title, startDate, duration });

export function planExtension(configuration, count) {
  if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) return refuse(`--count is a whole number from 1 to ${MAX_COUNT}`);
  if (configuration === null || typeof configuration !== "object") return refuse("the iteration field has no readable configuration");
  const active = readSlots(configuration.iterations, "active iterations");
  const completed = readSlots(configuration.completedIterations ?? [], "completed iterations");
  const problem = active.problem ?? completed.problem;
  if (problem !== undefined) return refuse(problem);
  const known = [...active.slots, ...completed.slots];
  if (known.length === 0) return refuse("the field has no iteration to continue from: create the first one in the project settings");
  const last = known.reduce((best, slot) => (endOf(slot) > endOf(best) ? slot : best));
  const duration = configuration.duration ?? last.duration;
  if (!validLength(duration)) return refuse("the field has no valid iteration length");
  const numbers = known.map((slot) => Number(TITLE_NUMBER.exec(slot.title)?.[1])).filter(Number.isInteger);
  const first = (numbers.length === 0 ? known.length : Math.max(...numbers)) + 1;
  const added = [];
  let next = endOf(last);
  for (let index = 0; index < count; index += 1) {
    added.push({ title: `Iteration ${first + index}`, startDate: isoOf(next), duration });
    next += duration * DAY_MS;
  }
  const kept = [...active.slots].sort((left, right) => left.start - right.start).map(written);
  const iterations = [...kept, ...added];
  return { ok: true, added, iterations, startDate: iterations[0].startDate, duration };
}
