import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const SCRIPTS = "plugins/calmer/skills/calmer/scripts";
export const OMP = "plugins/calmer/omp";
export const CODE_FILE = /\.(?:mjs|cjs|js)$/;
export const SKIPPED = /^(?:tests\/fixtures\/|\.claude\/|\.agents\/|\.omp\/|node_modules\/|.*\/node_modules\/)/;

export function listFiles(root) {
  const out = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return [...new Set(out.split("\0").filter(Boolean))].sort();
}

export const isSourceFile = (path) => CODE_FILE.test(path) && !SKIPPED.test(path);

export function sourceFiles(root) {
  return listFiles(root).filter(isSourceFile);
}

export function readSources(root, paths) {
  return new Map(paths.map((path) => [path, readFileSync(join(root, path), "utf8")]));
}

export const scriptFiles = (root) => sourceFiles(root).filter((path) => path.startsWith(`${SCRIPTS}/`));
export const ompFiles = (root) => sourceFiles(root).filter((path) => path.startsWith(`${OMP}/`));
