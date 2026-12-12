import { join, relative } from "node:path";
import { worktreeRoots, worktreesDir, worktreesRoot } from "../paths.mjs";
import { real } from "./repository.mjs";

export function layoutDirs(home, identity) {
  const inner = relative(worktreesRoot(home), worktreesDir(home, identity));
  return worktreeRoots(home).map((root) => join(root, inner));
}

export const underLayout = (home, identity, path) => layoutDirs(home, identity).some((dir) => real(path).startsWith(`${real(dir)}/`));
