import { lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";

const JUNK_FILES = Object.freeze([".DS_Store", ".localized", "Thumbs.db", "desktop.ini", ".directory"]);
const JUNK_FOLDERS = Object.freeze([".Spotlight-V100", ".Trashes", ".fseventsd", ".TemporaryItems", ".AppleDouble"]);
const APPLE_DOUBLE_PREFIX = "._";

const isJunkFile = (name) => JUNK_FILES.includes(name) || name.startsWith(APPLE_DOUBLE_PREFIX);

export function holdsWork(folder) {
  try {
    if (!lstatSync(folder).isDirectory()) return true;
  } catch (error) {
    return error?.code !== "ENOENT";
  }
  const pending = [folder];
  while (pending.length > 0) {
    const current = pending.pop();
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return true;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!JUNK_FOLDERS.includes(entry.name)) pending.push(join(current, entry.name));
      } else if (!isJunkFile(entry.name)) {
        return true;
      }
    }
  }
  return false;
}
