import { reviewData } from "./settings.mjs";

const isLimit = (value) => Number.isInteger(value) && value >= 1;

export function waitingLimitOf(read, data = reviewData()) {
  const given = read("wip.review_queue");
  if (given === "off") return null;
  return isLimit(given) ? given : data.limits.waiting;
}

export const waitingWarning = ({ waiting, limit }) =>
  `Agent pull requests waiting for you: ${waiting}. The limit is ${limit} (wip.review_queue). Start another one anyway? This is only a warning; nothing is refused.`;

export function reviewQueueNotice({ read, waiting, data = reviewData() }) {
  const limit = waitingLimitOf(read, data);
  if (limit === null || !Number.isInteger(waiting) || waiting < limit) return null;
  return waitingWarning({ waiting, limit });
}
