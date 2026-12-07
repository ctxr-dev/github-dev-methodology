import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)(["'])(\.{1,2}\/[^"']+)\1/gm;

export function relativeImports(source) {
  return [...source.matchAll(SPECIFIER)].map((match) => match[2]);
}

export function reachableFrom(entries, { stop = new Set() } = {}) {
  const seen = new Set();
  const queue = [...entries];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file) || stop.has(file) || !existsSync(file)) continue;
    seen.add(file);
    if (!/\.(mjs|js)$/.test(file)) continue;
    for (const specifier of relativeImports(readFileSync(file, "utf8"))) queue.push(resolve(dirname(file), specifier));
  }
  return [...seen];
}
