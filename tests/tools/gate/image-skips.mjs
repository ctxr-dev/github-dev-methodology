import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const LIST_PATH = new URL("./image-skips.json", import.meta.url);
export const SKIP_REPORTER = fileURLToPath(new URL("./skip-reporter.mjs", import.meta.url));

function skipOf(line) {
  try {
    const { test, file, message } = JSON.parse(line);
    return [test, file, message].every((field) => typeof field === "string") ? [{ test, file, message }] : [];
  } catch {
    return [];
  }
}

export const skippedTests = (text) => text.split("\n").flatMap(skipOf);

export function loadImageSkips(path = LIST_PATH) {
  return JSON.parse(readFileSync(path, "utf8")).skips;
}

export function excuseSkips(entry, skipped, imageSkips) {
  if (!(entry.skipped > 0)) return entry;
  const excused = skipped.flatMap(({ test, file, message }) => {
    const listed = imageSkips.find((item) => item.test === test && item.file === file);
    return listed === undefined ? [] : [{ test, message, spec: listed.spec, decision: listed.decision }];
  });
  return excused.length === 0 ? entry : { ...entry, skipped: entry.skipped - excused.length, excused };
}
