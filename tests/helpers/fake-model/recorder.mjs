import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function createRecorder() {
  const requests = [];
  return {
    requests,
    add: (entry) => requests.push(entry),
    containing: (text) => requests.filter((entry) => entry.bodyText.includes(text)),
  };
}

const slug = (method, path) => `${method}-${path}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function writeRecords(dir, requests) {
  mkdirSync(dir, { recursive: true });
  requests.forEach((entry, position) => {
    const name = `${String(position + 1).padStart(3, "0")}-${slug(entry.method, entry.path)}.json`;
    writeFileSync(join(dir, name), `${JSON.stringify(entry, null, 2)}\n`);
  });
}
