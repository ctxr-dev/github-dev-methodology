import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ARCHIVE_DATE_PREFIX = /^\d{4}-\d{2}-\d{2}-/;

const byName = (a, b) => (a.name < b.name ? -1 : 1);

function subdirectories(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .sort(byName)
    .map((entry) => entry.name);
}

export function listChanges(root) {
  const changesDir = join(root, "openspec", "changes");
  const archiveDir = join(changesDir, "archive");
  return {
    active: subdirectories(changesDir)
      .filter((name) => name !== "archive")
      .map((name) => ({ id: name, dir: join(changesDir, name) })),
    archived: subdirectories(archiveDir)
      .map((name) => ({ id: name.replace(ARCHIVE_DATE_PREFIX, ""), dir: join(archiveDir, name) })),
  };
}

export function specFiles(specsDir) {
  const found = [];
  const walk = (dir, segments) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort(byName)) {
      if (entry.name.startsWith(".")) continue;
      if (entry.isDirectory()) walk(join(dir, entry.name), [...segments, entry.name]);
      else if (entry.name === "spec.md" && segments.length > 0) {
        found.push({ capability: segments.join("/"), file: join(dir, entry.name) });
      }
    }
  };
  walk(specsDir, []);
  return found;
}
