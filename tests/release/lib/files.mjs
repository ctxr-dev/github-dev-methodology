import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function readText(root, path) {
  const full = join(root, path);
  return existsSync(full) ? readFileSync(full, "utf8") : null;
}

export function readJson(root, path) {
  const text = readText(root, path);
  if (text === null) return { problem: `${path} is missing` };
  try {
    return { value: JSON.parse(text) };
  } catch {
    return { problem: `${path} is not valid JSON` };
  }
}

export function sectionOf(lines, heading) {
  const start = lines.indexOf(heading);
  if (start < 0) return null;
  const depth = heading.match(/^#+/)[0].length;
  const closer = new RegExp(`^#{1,${depth}} `);
  const end = lines.findIndex((line, index) => index > start && closer.test(line));
  return lines.slice(start + 1, end < 0 ? undefined : end);
}
