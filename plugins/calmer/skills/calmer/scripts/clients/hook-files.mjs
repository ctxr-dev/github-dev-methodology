import { closeSync, constants, fstatSync, openSync, readSync } from "node:fs";
import { resolve } from "node:path";

export const MAX_FILE_BYTES = 1024 * 1024;
const UNREADABLE = Object.freeze({ kind: "unreadable" });

function readRegular(path) {
  const descriptor = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(descriptor);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return UNREADABLE;
    const buffer = Buffer.alloc(stat.size + 1);
    const length = readSync(descriptor, buffer, 0, buffer.length, 0);
    return length > stat.size ? UNREADABLE : { kind: "file", text: buffer.toString("utf8", 0, length) };
  } finally {
    closeSync(descriptor);
  }
}

export function readRegularFile(path, cwd) {
  try {
    return readRegular(resolve(typeof cwd === "string" && cwd !== "" ? cwd : process.cwd(), path));
  } catch {
    return UNREADABLE;
  }
}
