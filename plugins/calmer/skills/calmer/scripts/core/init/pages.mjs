import { KEEP_OPTION, MORE_OPTION } from "./categories.mjs";

const PAGE_ONE_ORDER = Object.freeze(["permissions", "pull-requests"]);
const MIN_LIMIT = 3;
const option = (category) => ({ id: category.id, text: category.title });

function checkLimit(limit) {
  if (limit !== Infinity && (!Number.isInteger(limit) || limit < MIN_LIMIT)) throw new RangeError(`calmer: a client must show at least ${MIN_LIMIT} options per question`);
}

function laterPages(remaining, limit) {
  const result = [];
  let left = remaining;
  while (left.length > limit) {
    result.push([...left.slice(0, limit - 1), MORE_OPTION]);
    left = left.slice(limit - 1);
  }
  if (left.length > 0) result.push(left);
  return result;
}

export function pages(live, { limit = 4 } = {}) {
  checkLimit(limit);
  const all = [KEEP_OPTION, ...live.map(option)];
  if (all.length <= limit) return [all];
  const first = [KEEP_OPTION, ...PAGE_ONE_ORDER.map((id) => live.find((category) => category.id === id)).filter(Boolean).map(option)].slice(0, limit - 1);
  const used = new Set(first.map((entry) => entry.id));
  const rest = live.filter((category) => !used.has(category.id)).map(option);
  return [[...first, MORE_OPTION], ...laterPages(rest, limit)];
}
