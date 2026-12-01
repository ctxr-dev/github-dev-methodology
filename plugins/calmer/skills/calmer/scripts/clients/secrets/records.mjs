import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

function readRecord(path) {
  try {
    const value = JSON.parse(readFileSync(path, "utf8"));
    return isObject(value) && typeof value.id === "string" ? value : null;
  } catch {
    return null;
  }
}

export function contributionRecords(home) {
  let names;
  try {
    names = readdirSync(join(home, "contrib")).sort();
  } catch {
    return [];
  }
  return names.map((name) => readRecord(join(home, "contrib", name, "record.json"))).filter((record) => record !== null);
}
