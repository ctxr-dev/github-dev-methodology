import { filesUnder } from "./git.mjs";

const OWNERSHIP_FOLDER = "openspec/ownership";
const OWNERSHIP_FILE = /^openspec\/ownership\/([a-z0-9]+(?:-[a-z0-9]+)*)\.json$/;
const TYPED_BRANCH = /^[^/]+\/(.+)$/;
const OWNERSHIP_BRANCH = /^chore\/ownership-.+$/;

export function changeIdsAt(root, base) {
  return filesUnder(root, base, OWNERSHIP_FOLDER).map((path) => OWNERSHIP_FILE.exec(path)?.[1]).filter((id) => id !== undefined);
}

const namesChange = (rest) => (id) => rest === id || rest.startsWith(`${id}-`);

export function classifyBranch(branch, ids) {
  if (OWNERSHIP_BRANCH.test(branch)) return { kind: "ownership" };
  const rest = TYPED_BRANCH.exec(branch)?.[1];
  if (rest === undefined) return { kind: "untyped" };
  const id = ids.filter(namesChange(rest)).sort((a, b) => b.length - a.length)[0];
  return id === undefined ? { kind: "unnamed", rest } : { kind: "change", id };
}
