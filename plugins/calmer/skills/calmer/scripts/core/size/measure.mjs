import { LARGEST_SHOWN } from "./limits.mjs";

const MAX_PATTERN = 200;
const MAX_SEGMENTS = 256;

function segmentMatches(pattern, text) {
  let at = 0;
  let from = 0;
  let star = -1;
  let mark = 0;
  while (from < text.length) {
    if (at < pattern.length && (pattern[at] === "?" || pattern[at] === text[from])) {
      at += 1;
      from += 1;
    } else if (at < pattern.length && pattern[at] === "*") {
      star = at;
      mark = from;
      at += 1;
    } else if (star >= 0) {
      at = star + 1;
      mark += 1;
      from = mark;
    } else return false;
  }
  while (pattern[at] === "*") at += 1;
  return at === pattern.length;
}

const closure = (active, want) => {
  for (let at = 0; at < want.length; at += 1) if (active.has(at) && want[at] === "**") active.add(at + 1);
  return active;
};

export function globMatches(pattern, path) {
  if (typeof pattern !== "string" || pattern === "" || pattern.length > MAX_PATTERN) throw new TypeError(`calmer: a size exclusion is a glob of 1 to ${MAX_PATTERN} characters`);
  const want = pattern.split("/");
  const have = path.split("/");
  if (have.length > MAX_SEGMENTS) return false;
  let active = closure(new Set([0]), want);
  for (const segment of have) {
    const next = new Set();
    for (const at of active) {
      if (at >= want.length) continue;
      if (want[at] === "**") next.add(at);
      else if (segmentMatches(want[at], segment)) next.add(at + 1);
    }
    active = closure(next, want);
  }
  return active.has(want.length);
}

export function isExcluded(path, patterns) {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return patterns.some((pattern) => globMatches(pattern, pattern.includes("/") ? path : name));
}

export function measure(files, patterns = []) {
  const counted = files.filter((file) => !isExcluded(file.path, patterns)).map((file) => ({ path: file.path, lines: (file.additions ?? 0) + (file.deletions ?? 0) }));
  const largest = [...counted].sort((left, right) => right.lines - left.lines || left.path.localeCompare(right.path)).slice(0, LARGEST_SHOWN);
  return Object.freeze({ files: counted.length, lines: counted.reduce((sum, file) => sum + file.lines, 0), excluded: files.length - counted.length, largest: Object.freeze(largest) });
}
