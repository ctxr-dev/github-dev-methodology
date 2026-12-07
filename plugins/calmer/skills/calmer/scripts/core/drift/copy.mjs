import { readFileSync } from "node:fs";
import { join } from "node:path";

export const loadCopy = (dir, read = readFileSync) => JSON.parse(String(read(join(dir, "copy.json"), "utf8")));

export const loadLimit = (dir, read = readFileSync) => JSON.parse(String(read(join(dir, "limit.json"), "utf8"))).limit;

export const loadReportOffer = (skillDir, read = readFileSync) => JSON.parse(String(read(join(skillDir, "assets", "contribute", "copy.json"), "utf8"))).texts["CT-REPORT"];

export const fill = (template, values) => String(template).replace(/\{([a-zA-Z]+)\}/g, (whole, name) => (values[name] === undefined ? whole : String(values[name])));

export function textsOf(value) {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(textsOf);
  return value !== null && typeof value === "object" ? Object.values(value).flatMap(textsOf) : [];
}
