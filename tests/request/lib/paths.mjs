import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

export const REPO_ROOT = join(HERE, "..", "..", "..");
export const SKILL_DIR = join(REPO_ROOT, "plugins", "calmer", "skills", "calmer");
export const SCRIPTS_DIR = join(SKILL_DIR, "scripts");
export const REQUEST_DIR = join(SCRIPTS_DIR, "core", "request");
export const TRANSPORT_FILE = join(SCRIPTS_DIR, "providers", "github", "transport.mjs");
export const SINKS_DIR = join(SKILL_DIR, "assets", "sinks");
export const FIXTURES_DIR = join(REPO_ROOT, "tests", "fixtures", "request");
export const LIB_DIR = HERE;

export const scriptUrl = (relative) => pathToFileURL(join(SCRIPTS_DIR, relative)).href;

export function tmpDir(t, prefix = "request-") {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
export const DATA_DIR = join(SKILL_DIR, "assets", "data", "secrets");
