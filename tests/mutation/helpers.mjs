import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const MUTATION_DIR = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = join(MUTATION_DIR, "..", "..");
export const FIXTURES = join(REPO_ROOT, "tests", "fixtures", "mutation");

export function tmpDir(t, prefix = "mutation-test-") {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export function writeTree(root, files) {
  for (const [path, content] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}

export const readText = (root, path) => readFileSync(join(root, path), "utf8");
