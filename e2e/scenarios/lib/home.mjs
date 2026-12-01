import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function homeSnapshot(dir) {
  const found = {};
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name);
    found[path.slice(dir.length + 1)] = entry.isFile() ? readFileSync(path, "utf8") : null;
  }
  return found;
}

export function skewVersion(file, version) {
  const text = readFileSync(file, "utf8");
  writeFileSync(file, `${JSON.stringify({ ...JSON.parse(text), v: version }, null, 2)}\n`);
  return text;
}

export function backdate(file, field, hours) {
  const document = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, `${JSON.stringify({ ...document, [field]: new Date(Date.now() - hours * 3_600_000).toISOString() }, null, 2)}\n`);
}

export function renamedKey(snapshot, from, to) {
  const { [from]: kept, ...rest } = snapshot;
  return { ...rest, [to]: kept };
}
