export const DEFAULT_PER = 3;

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const SCENARIO_HEADING = /^ {0,3}#{1,6}[ \t]+Scenario:[ \t]*(\S.*?)[ \t]*#*[ \t]*$/i;
const UNCHANGED_TITLE = /^unchanged\b/i;
const UNCHANGED_ITEM = /^\s*[-*]\s+\[[ xX]\]\s+(UNCHANGED:\s+\S.*)$/;

export function readTask(text) {
  const titles = [];
  const unchanged = [];
  let fence = null;
  for (const line of String(text).split("\n")) {
    const mark = FENCE.exec(line)?.[1][0] ?? null;
    if (fence === null && mark !== null) fence = mark;
    else if (fence !== null) fence = mark === fence ? null : fence;
    else {
      const heading = SCENARIO_HEADING.exec(line);
      if (heading !== null) titles.push(heading[1]);
      else if (UNCHANGED_ITEM.test(line)) unchanged.push(UNCHANGED_ITEM.exec(line)[1].trim());
    }
  }
  return { scenarios: titles.filter((title) => !UNCHANGED_TITLE.test(title)), unchanged: [...titles.filter((title) => UNCHANGED_TITLE.test(title)), ...unchanged] };
}

function evenSlices(titles) {
  const slices = Math.min(titles.length, Math.max(2, Math.ceil(titles.length / DEFAULT_PER)));
  const base = Math.floor(titles.length / slices);
  const extra = titles.length % slices;
  let at = 0;
  return Array.from({ length: slices }, (_, index) => {
    const size = base + (index < extra ? 1 : 0);
    at += size;
    return titles.slice(at - size, at);
  });
}

export function planSlices(titles, { per = null }) {
  if (titles.length === 0) return [];
  if (per === null) return evenSlices(titles);
  return Array.from({ length: Math.ceil(titles.length / per) }, (_, index) => titles.slice(index * per, (index + 1) * per));
}
