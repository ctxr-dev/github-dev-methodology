import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

export const MAX_FILE_BYTES = 1024 * 1024;
const UNREADABLE = Object.freeze({ kind: "unreadable" });

function readRegular(path) {
  const stat = statSync(path);
  if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return UNREADABLE;
  const bytes = readFileSync(path);
  return bytes.length > MAX_FILE_BYTES ? UNREADABLE : { kind: "file", text: bytes.toString("utf8") };
}

export function readRegularFile(path, cwd) {
  try {
    return readRegular(resolve(typeof cwd === "string" && cwd !== "" ? cwd : process.cwd(), path));
  } catch {
    return UNREADABLE;
  }
}
