import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "assets", "outcome-copy", "reasons.json");

let cached = null;

export function reasonSentences() {
  if (cached === null) cached = Object.freeze(JSON.parse(readFileSync(FILE, "utf8")));
  return cached;
}

export function renderReason(reason, values = {}) {
  const sentence = reasonSentences()[reason];
  if (sentence === undefined) return null;
  return sentence.replace(/\{(\w+)\}/g, (whole, key) => (key in values ? String(values[key]) : whole));
}
