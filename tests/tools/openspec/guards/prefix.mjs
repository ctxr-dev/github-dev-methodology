import { DataError } from "../lib/data-error.mjs";
import { changedPaths, currentBranch, fileAt } from "../lib/git.mjs";
import { loadGeneratedOutputs } from "../lib/generators.mjs";
import { parseOwnershipText } from "../lib/ownership.mjs";
import { coversPath } from "../lib/path-prefix.mjs";

export const name = "prefix";

const BRANCH_CHANGE = /^[^/]+\/(.+)$/;

const ownershipPath = (id) => `openspec/ownership/${id}.json`;

function widenedFindings(root, head, id, owned) {
  const headText = fileAt(root, head, ownershipPath(id));
  if (headText === undefined) return [];
  return parseOwnershipText(id, headText).prefixes
    .filter((prefix) => !owned.prefixes.some((basePrefix) => coversPath(basePrefix, prefix)))
    .map((prefix) => `${ownershipPath(id)} adds the prefix "${prefix}"; a branch may only narrow its own ownership file`);
}

async function branchFindings(root, base, head, branch) {
  const id = BRANCH_CHANGE.exec(branch)?.[1];
  const baseText = id === undefined ? undefined : fileAt(root, base, ownershipPath(id));
  if (baseText === undefined) return [];
  const owned = parseOwnershipText(id, baseText);
  const outputs = await loadGeneratedOutputs(root, { ref: base });
  const allowed = [...owned.prefixes, `openspec/changes/${id}`, ...outputs.keys()];
  const paths = changedPaths(root, base, head);
  const outside = paths
    .filter((path) => path !== ownershipPath(id) && !allowed.some((prefix) => coversPath(prefix, path)))
    .map((path) => `${path}: outside the prefixes of ${id} in ${ownershipPath(id)} at ${base}`);
  const widened = paths.includes(ownershipPath(id)) ? widenedFindings(root, head, id, owned) : [];
  return [...outside, ...widened];
}

export async function check({ root, base, head = "HEAD", branch }) {
  if (!base) return ["prefix needs the base tip as <base>"];
  try {
    return await branchFindings(root, base, head, branch ?? currentBranch(root));
  } catch (error) {
    if (error instanceof DataError) return error.problems;
    return [error.message];
  }
}
