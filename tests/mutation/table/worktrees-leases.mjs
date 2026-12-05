const WORK = "plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
const COPY_LIST = "plugins/calmer/skills/calmer/scripts/core/worktrees/copy-list.mjs";
const NAMES = "plugins/calmer/skills/calmer/scripts/core/worktrees/names.mjs";

const ONE_BRANCH_TEST = "tests/worktrees/one-branch.test.mjs";
const COPY_SYMLINK_TEST = "tests/worktrees/copy-symlink.test.mjs";
const REFNAME_TEST = "tests/worktrees/refname-verdict.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const SECOND_BRANCH = killer(ONE_BRANCH_TEST, "a key that is still held refuses a second branch and names the first");
const MERGED_STAYS_REFUSED = killer(ONE_BRANCH_TEST, "a squash-merged key stays refused after cleanup removed its branch, and the -2 key is free");
const OWN_RULES_REFUSED = killer(ONE_BRANCH_TEST, "an own-rules key whose branch was merged and pruned is refused too");
const SYMLINKED_FOLDER = killer(COPY_SYMLINK_TEST, "a copy never writes through a symlinked folder of the new worktree");
const SYMLINK_DEEPER = killer(COPY_SYMLINK_TEST, "a symlink deeper in the destination path is refused as well");
const ONE_VERDICT = killer(REFNAME_TEST, "the work command and the naming engine give one verdict on every branch name");

export const rows = [
  { id: "m321-a-held-key-takes-a-second-branch", mutant: "M321", defect: "work does not compare the requested branch with the branch of a key that is still held, so a second branch for the key is ignored and the command exits 0", killedBy: [SECOND_BRANCH], edits: [swap(WORK, "head?.branch && branch !== null && branch !== head.branch", "head?.branch && false")] },
  { id: "m322-a-pruned-key-is-resurrected", mutant: "M322", defect: "work does not refuse a key whose branch was merged and then removed by cleanup, so the key restarts at the next epoch on a new branch", killedBy: [MERGED_STAYS_REFUSED, OWN_RULES_REFUSED], edits: [swap(WORK, "const resurrected = await refuseResurrection(kit, chain, wanted ?? head?.branch ?? null);", "const resurrected = null;")] },
  { id: "m323-a-copy-follows-a-symlinked-folder", mutant: "M323", defect: "the worktree copy does not refuse a destination folder that is a symlink, so a file listed in .worktreeinclude is written outside the new worktree", killedBy: [SYMLINKED_FOLDER, SYMLINK_DEEPER], edits: [swap(COPY_LIST, "if (stat.isSymbolicLink()) throw new Error(", "if (false) throw new Error(")] },
  { id: "m324-the-work-check-has-its-own-name-rules", mutant: "M324", defect: "the work check accepts a branch name that the naming engine refuses, such as HEAD or a part that ends with .lock, because it does not read the shared rules", killedBy: [ONE_VERDICT], edits: [swap(NAMES, "const problem = refProblem(text);", "const problem = null;")] },
];
