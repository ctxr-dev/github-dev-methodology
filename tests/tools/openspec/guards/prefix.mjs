import { changeIdsAt, classifyBranch } from "../lib/branch-change.mjs";
import { DataError } from "../lib/data-error.mjs";
import { changedPaths, currentBranch, fileAt, filesUnder } from "../lib/git.mjs";
import { loadGeneratedOutputs } from "../lib/generators.mjs";
import { parseOwnershipText } from "../lib/ownership.mjs";
import { coversPath } from "../lib/path-prefix.mjs";

export const name = "prefix";

const OWNERSHIP_FOLDER = "openspec/ownership/";
const NAMING = "name the branch <type>/<change-id> or <type>/<change-id>-<suffix> with an id from openspec/ownership, or chore/ownership-<suffix> for a change under openspec/ownership only";

const ownershipPath = (id) => `${OWNERSHIP_FOLDER}${id}.json`;

function widenedFindings(root, head, id, owned) {
  const headText = fileAt(root, head, ownershipPath(id));
  if (headText === undefined) return [];
  return parseOwnershipText(id, headText).prefixes
    .filter((prefix) => !owned.prefixes.some((basePrefix) => coversPath(basePrefix, prefix)))
    .map((prefix) => `${ownershipPath(id)} adds the prefix "${prefix}"; a branch may only narrow its own ownership file`);
}

const ARCHIVE_FOLDER = /^openspec\/changes\/archive\/\d{4}-\d{2}-\d{2}-(.+?)\//;

function mainSpecsOfDeltas(root, base, id) {
  const folder = `openspec/changes/${id}/specs`;
  return new Set(filesUnder(root, base, folder)
    .map((path) => path.slice(folder.length + 1))
    .filter((relative) => relative.endsWith("/spec.md"))
    .map((relative) => `openspec/specs/${relative}`));
}

function archiveOutput(id, mainSpecs, path) {
  return ARCHIVE_FOLDER.exec(path)?.[1] === id || path === `openspec/receipts/${id}.json` || mainSpecs.has(path);
}

const untypedFinding = (branch) => `branch ${branch} is not <type>/<name>: ${NAMING}`;
const unnamedFinding = (branch, base, rest) => `branch ${branch} names no change: ${ownershipPath(rest)} does not exist at ${base} and no id in openspec/ownership equals ${rest} or starts it before a dash; ${NAMING}`;
const emptyFinding = (branch) => `branch ${branch} changes nothing: a chore/ownership-* branch must change files under ${OWNERSHIP_FOLDER}`;
const ownershipPathFinding = (path) => `${path}: a chore/ownership-* branch may change only files under ${OWNERSHIP_FOLDER}`;

function ownershipBranchFindings(root, base, head, branch) {
  const paths = changedPaths(root, base, head);
  if (paths.length === 0) return [emptyFinding(branch)];
  return paths.filter((path) => !path.startsWith(OWNERSHIP_FOLDER)).map(ownershipPathFinding);
}

async function changeFindings(root, base, head, id) {
  const owned = parseOwnershipText(id, fileAt(root, base, ownershipPath(id)));
  const outputs = await loadGeneratedOutputs(root, { ref: base });
  const allowed = [...owned.prefixes, `openspec/changes/${id}`, ...outputs.keys()];
  const mainSpecs = mainSpecsOfDeltas(root, base, id);
  const inside = (path) => allowed.some((prefix) => coversPath(prefix, path)) || archiveOutput(id, mainSpecs, path);
  const paths = changedPaths(root, base, head);
  const outside = paths
    .filter((path) => path !== ownershipPath(id) && !inside(path))
    .map((path) => `${path}: outside the prefixes of ${id} in ${ownershipPath(id)} at ${base}`);
  const widened = paths.includes(ownershipPath(id)) ? widenedFindings(root, head, id, owned) : [];
  return [...outside, ...widened];
}

async function branchFindings(root, base, head, branch) {
  const found = classifyBranch(branch, changeIdsAt(root, base));
  if (found.kind === "ownership") return ownershipBranchFindings(root, base, head, branch);
  if (found.kind === "untyped") return [untypedFinding(branch)];
  if (found.kind === "unnamed") return [unnamedFinding(branch, base, found.rest)];
  return changeFindings(root, base, head, found.id);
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
