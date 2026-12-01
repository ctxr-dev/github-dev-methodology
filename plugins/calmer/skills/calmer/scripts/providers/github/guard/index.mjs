import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const OPERATIONS_FILE = join(dirname(fileURLToPath(import.meta.url)), "operations.json");

const freeze = (value) => {
  if (value !== null && typeof value === "object") for (const inner of Object.values(value)) freeze(inner);
  return Object.freeze(value);
};

let loaded = null;
const load = () => (loaded ??= freeze(JSON.parse(readFileSync(OPERATIONS_FILE, "utf8"))));

let combined = null;

export const operations = () => load().operations;
export const forms = () => load().forms;
export const sources = () => load().sources;
export const guardPatterns = () => (combined ??= Object.freeze([...load().forms, ...load().operations]));
