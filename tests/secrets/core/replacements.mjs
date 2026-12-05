import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { joinExample } from "../../tools/secrets/rules.mjs";
import { DATA_DIR } from "./maskers.mjs";

const SHARDS = join(DATA_DIR, "shards");

const linesOf = (name) => readFileSync(join(SHARDS, name), "utf8").split("\n").filter((line) => line !== "");

export function shippedExamples() {
  return readdirSync(SHARDS)
    .sort()
    .flatMap((name) =>
      linesOf(name).flatMap((line) => {
        const rule = JSON.parse(line);
        return rule.examples.map((example) => ({ id: rule.id, text: joinExample(example) }));
      }),
    );
}

export function mergedRegions(hits) {
  const regions = [];
  for (const hit of [...hits].sort((left, right) => left.start - right.start || right.end - left.end)) {
    const last = regions[regions.length - 1];
    if (last !== undefined && hit.start < last.end) last.end = Math.max(last.end, hit.end);
    else regions.push({ start: hit.start, end: hit.end });
  }
  return regions;
}

export function replacementsOf(text, regions, masked) {
  const found = [];
  let from = 0;
  let cursor = 0;
  for (let index = 0; index < regions.length; index += 1) {
    const gap = text.slice(from, regions[index].start);
    if (!masked.startsWith(gap, cursor)) return null;
    cursor += gap.length;
    const next = regions[index + 1];
    const tail = text.slice(regions[index].end, next === undefined ? text.length : next.start);
    if (next === undefined && !masked.endsWith(tail)) return null;
    const end = next === undefined ? masked.length - tail.length : masked.indexOf(tail, cursor + 1);
    if (end < cursor) return null;
    found.push(masked.slice(cursor, end));
    cursor = end;
    from = regions[index].end;
  }
  return found;
}
