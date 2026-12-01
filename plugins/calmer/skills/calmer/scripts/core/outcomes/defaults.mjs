import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "assets", "registry", "review.json");
const PREFIX = "review.";

let cached = null;

export function reviewDefaults() {
  if (cached === null) {
    const rows = JSON.parse(readFileSync(FILE, "utf8"));
    cached = Object.freeze(Object.fromEntries(rows.map((row) => [row.id.slice(PREFIX.length), Object.freeze(row.default)])));
  }
  return cached;
}
