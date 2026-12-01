import { existsSync } from "node:fs";
import { join } from "node:path";

export const DIRECTORY_KIND = "ratelimit-dir";
const MARKER = ".created";

export function directoryEnsurer(atomic) {
  return async (dir) => {
    if (existsSync(dir)) return;
    const marker = join(dir, MARKER);
    await atomic.writeKind(DIRECTORY_KIND, marker, { v: 2 });
    atomic.removeKind(DIRECTORY_KIND, marker);
  };
}
