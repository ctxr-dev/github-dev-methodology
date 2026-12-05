const WORK = "plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
const COPY_LIST = "plugins/calmer/skills/calmer/scripts/core/worktrees/copy-list.mjs";
const NAMES = "plugins/calmer/skills/calmer/scripts/core/worktrees/names.mjs";
const RUNTIME = "plugins/calmer/skills/calmer/scripts/core/worktrees/runtime.mjs";
const HOLDER = "plugins/calmer/skills/calmer/scripts/core/leases/holder.mjs";

const ONE_BRANCH_TEST = "tests/worktrees/one-branch.test.mjs";
const COPY_SYMLINK_TEST = "tests/worktrees/copy-symlink.test.mjs";
const REFNAME_TEST = "tests/worktrees/refname-verdict.test.mjs";
const SUBAGENT_TEST = "tests/worktrees/subagent-holder.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const SECOND_BRANCH = killer(ONE_BRANCH_TEST, "a key that is still held refuses a second branch and names the first");
const MERGED_STAYS_REFUSED = killer(ONE_BRANCH_TEST, "a squash-merged key stays refused after cleanup removed its branch, and the -2 key is free");
const OWN_RULES_REFUSED = killer(ONE_BRANCH_TEST, "an own-rules key whose branch was merged and pruned is refused too");
const SYMLINKED_FOLDER = killer(COPY_SYMLINK_TEST, "a copy never writes through a symlinked folder of the new worktree");
const SYMLINK_DEEPER = killer(COPY_SYMLINK_TEST, "a symlink deeper in the destination path is refused as well");
const ONE_VERDICT = killer(REFNAME_TEST, "the work command and the naming engine give one verdict on every branch name");
const ROOT_FROM_FOLDER = killer(SUBAGENT_TEST, "the root session id comes from the folder that holds a subagent session file");
const SUBAGENT_RESOLVES = killer(SUBAGENT_TEST, "an OMP subagent resolves to the root session and does not lease for itself");
const ROOT_STAYS_OWN = killer(SUBAGENT_TEST, "an OMP root session, and an OMP session without a session file, stay their own holder");
const CONTINUE_EACH_OTHER = killer(SUBAGENT_TEST, "a key the root session holds can be continued by its subagent, and the other way round");
const SUB_CLAIM_UNDER_ROOT = killer(SUBAGENT_TEST, "a key a subagent claims is recorded under the root session");

export const rows = [
  { id: "m321-a-held-key-takes-a-second-branch", mutant: "M321", defect: "work does not compare the requested branch with the branch of a key that is still held, so a second branch for the key is ignored and the command exits 0", killedBy: [SECOND_BRANCH], edits: [swap(WORK, "head?.branch && branch !== null && branch !== head.branch", "head?.branch && false")] },
  { id: "m322-a-pruned-key-is-resurrected", mutant: "M322", defect: "work does not refuse a key whose branch was merged and then removed by cleanup, so the key restarts at the next epoch on a new branch", killedBy: [MERGED_STAYS_REFUSED, OWN_RULES_REFUSED], edits: [swap(WORK, "const resurrected = await refuseResurrection(kit, chain, wanted ?? head?.branch ?? null);", "const resurrected = null;")] },
  { id: "m323-a-copy-follows-a-symlinked-folder", mutant: "M323", defect: "the worktree copy does not refuse a destination folder that is a symlink, so a file listed in .worktreeinclude is written outside the new worktree", killedBy: [SYMLINKED_FOLDER, SYMLINK_DEEPER], edits: [swap(COPY_LIST, "if (stat.isSymbolicLink()) throw new Error(", "if (false) throw new Error(")] },
  { id: "m324-the-work-check-has-its-own-name-rules", mutant: "M324", defect: "the work check accepts a branch name that the naming engine refuses, such as HEAD or a part that ends with .lock, because it does not read the shared rules", killedBy: [ONE_VERDICT], edits: [swap(NAMES, "const problem = refProblem(text);", "const problem = null;")] },
  { id: "m325-a-subagent-leases-for-itself", mutant: "M325", defect: "the session read from the environment ignores PI_SESSION_FILE, so an OMP subagent keeps its own session id as the holder: the lease it takes is not the lease of its root session, and the root session cannot continue or release it", killedBy: [SUBAGENT_RESOLVES, CONTINUE_EACH_OTHER, SUB_CLAIM_UNDER_ROOT], edits: [swap(RUNTIME, "const parentId = rootSessionOf(env.PI_SESSION_FILE);", "const parentId = null;")] },
  { id: "m326-every-folder-names-a-root-session", mutant: "M326", defect: "the root session id is read from any parent folder of a session file, so a main session is taken for a subagent of a session that does not exist", killedBy: [ROOT_FROM_FOLDER, ROOT_STAYS_OWN], edits: [swap(HOLDER, "return ROOT_SESSION_FOLDER.exec(basename(dirname(sessionFile)))?.[1] ?? null;", "return basename(dirname(sessionFile));")] },
];
