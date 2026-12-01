import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const tempDir = (prefix = "wi-") => mkdtempSync(join(tmpdir(), prefix));

export function manifestDir(manifest, files = {}) {
  const dir = tempDir("wi-plan-");
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  const path = join(dir, "plan.json");
  writeFileSync(path, JSON.stringify(manifest));
  return { dir, path };
}

export const linkOutside = (dir, name, target) => symlinkSync(target, join(dir, name));
