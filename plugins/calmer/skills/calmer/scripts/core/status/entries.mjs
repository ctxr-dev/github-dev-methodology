import { leaseForPath, real } from "../worktrees/repository.mjs";

const LISTED_STATES = Object.freeze(["creating", "held", "released"]);

export function ownedOf({ summaries, trees }) {
  return summaries
    .filter((summary) => summary.head !== null && LISTED_STATES.includes(summary.head.state))
    .map(({ key, head }) => {
      const tree = trees.find((item) => real(item.path) === real(head.path)) ?? null;
      return { key, branch: tree?.branch ?? head.branch, path: head.path, tip: tree?.head ?? null, lease: head };
    });
}

export function foreignOf({ trees, heads, repository }) {
  return trees.filter((tree) => !tree.bare && real(tree.path) !== real(repository.mainRoot) && leaseForPath(heads, { path: tree.path, commonDir: repository.commonDir }) === null);
}

export const repoLabelOf = (repository) => (repository.identity.owner === null ? repository.id : `${repository.identity.owner}/${repository.identity.repo}`);
