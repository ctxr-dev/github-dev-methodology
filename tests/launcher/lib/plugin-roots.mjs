import { cpSync, mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";

const oddLabel = (name) => `inside a folder named ${name}`;
const ODD_FOLDERS = ["a#b", "a?b", "a%b", "a%41b", "a b"];

export const REAL = "the real path";
export const LABELS = Object.freeze([REAL, "a symlink to the plugin folder", "below a symlinked folder", ...ODD_FOLDERS.map(oddLabel)]);
export const OTHER_LABELS = LABELS.filter((label) => label !== REAL);

export function makeRoots({ root, plugin }) {
  const linked = join(root, "linked");
  symlinkSync(plugin, linked);
  const parentLink = join(root, "parent-link");
  symlinkSync(root, parentLink);
  const made = new Map([[REAL, plugin], [LABELS[1], linked], [LABELS[2], join(parentLink, "calmer")]]);
  for (const name of ODD_FOLDERS) {
    mkdirSync(join(root, name));
    cpSync(plugin, join(root, name, "calmer"), { recursive: true });
    made.set(oddLabel(name), join(root, name, "calmer"));
  }
  return made;
}
