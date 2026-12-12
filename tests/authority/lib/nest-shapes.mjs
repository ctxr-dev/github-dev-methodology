import { allowed, refused } from "./scan-shapes.mjs";

const PUSH = "git push origin feat/z";
const SENTINEL_WRITE = "echo x > ~/.calmer.configured";

const repeated = (unit, size, head = "", tail = "") => `${head}${unit.repeat(Math.max(1, Math.floor((size - head.length - tail.length) / unit.length)))}${tail}`;

const grouped = (body) => (size) => {
  const depth = Math.max(1, Math.floor((size - body.length) / 4));
  return "{ ".repeat(depth) + body + " }".repeat(depth);
};

export const NEST_SHAPES = {
  "a nest of groups around a command": [grouped("x;"), allowed],
  "a nest of groups around a push": [grouped(`${PUSH};`), refused],
  "a nest of groups around a write to a protected file": [grouped(`${SENTINEL_WRITE};`), refused],
  "a run of words before a write to a protected file": [(size) => repeated("a ", size, "echo ", `; ${SENTINEL_WRITE}`), refused],
  "a literal and a pattern that spell the same components": [() => "touch ~/.calmer.config\\*; touch ~/.calmer.config*", refused],
};

export function distinctNest(size) {
  let opens = "";
  let count = 0;
  while (opens.length * 2 < size - 8) {
    opens += `{ echo a${count}; `;
    count += 1;
  }
  return opens + " }".repeat(count);
}

export const distinctArguments = (text) => new Set(text.match(/\ba\d+\b/g)).size;
