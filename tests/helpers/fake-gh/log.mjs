import { appendFileSync, readFileSync } from "node:fs";

export function appendEntry(path, entry) {
  appendFileSync(path, `${JSON.stringify(entry)}\n`);
}

export function readEntries(path) {
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  return text.split("\n").filter((line) => line !== "").map((line) => JSON.parse(line));
}
