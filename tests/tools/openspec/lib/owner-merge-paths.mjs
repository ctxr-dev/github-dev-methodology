import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expandBraces, matchesPattern } from "../../gate/owner-merge.mjs";

const SKIPPED_FOLDERS = new Set([".git", "node_modules"]);
const LISTS_PATH = "openspec/ownership/_lists.json";

function filesBelow(folder, relative = "") {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = relative === "" ? entry.name : `${relative}/${entry.name}`;
    if (entry.isDirectory()) return SKIPPED_FOLDERS.has(entry.name) ? [] : filesBelow(join(folder, entry.name), path);
    return [path];
  });
}

function missingOptions(entry, paths) {
  return expandBraces(entry).filter((option) => !paths.some((path) => matchesPattern(option, path)));
}

export function ownerMergeFindings(root, { ownerMerge }) {
  const paths = filesBelow(root);
  return ownerMerge.flatMap((entry) => missingOptions(entry, paths).map((option) => {
    const named = option === entry ? "" : ` for ${option}`;
    return `${LISTS_PATH}: ownerMerge entry "${entry}" matches no file${named}`;
  }));
}
