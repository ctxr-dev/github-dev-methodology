import { readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

export const PIN_FILE = join("openspec", "pin.json");
const GIT_ENTRY = ".git";
const GITDIR_LINE = /^gitdir:\s*(.+)$/m;

function statOf(path) {
  try {
    return statSync(path);
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") return null;
    throw error;
  }
}

function textOf(path) {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") return null;
    throw error;
  }
}

function nearestCheckout(start) {
  let folder = start;
  for (;;) {
    const entry = statOf(join(folder, GIT_ENTRY));
    if (entry !== null) return { root: folder, entry };
    const parent = dirname(folder);
    if (parent === folder) return null;
    folder = parent;
  }
}

function mainRootOf(root) {
  const pointer = GITDIR_LINE.exec(textOf(join(root, GIT_ENTRY)) ?? "");
  if (pointer === null) return null;
  const gitDir = resolve(root, pointer[1].trim());
  const common = textOf(join(gitDir, "commondir"));
  if (common === null) return null;
  const commonDir = resolve(gitDir, common.trim());
  return basename(commonDir) === GIT_ENTRY ? dirname(commonDir) : null;
}

function checkoutRoots({ root, entry }) {
  if (entry.isDirectory()) return [root];
  const main = mainRootOf(root);
  return main === null ? [root] : [root, main];
}

const holdsPin = (root) => statOf(join(root, PIN_FILE))?.isFile() === true;

export function repositoryHoldsPin(cwd) {
  if (typeof cwd !== "string" || cwd === "") return true;
  try {
    const checkout = nearestCheckout(resolve(cwd));
    return checkout !== null && checkoutRoots(checkout).some(holdsPin);
  } catch {
    return true;
  }
}
