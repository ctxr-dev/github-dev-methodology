const WORK = "plugins/calmer/skills/calmer/scripts/core/worktrees/work.mjs";
const COPY_LIST = "plugins/calmer/skills/calmer/scripts/core/worktrees/copy-list.mjs";
const NAMES = "plugins/calmer/skills/calmer/scripts/core/worktrees/names.mjs";
const RUNTIME = "plugins/calmer/skills/calmer/scripts/core/worktrees/runtime.mjs";
const HOLDER = "plugins/calmer/skills/calmer/scripts/core/leases/holder.mjs";
const START_READINESS = "plugins/calmer/skills/calmer/scripts/core/worktrees/start-readiness.mjs";
const CLOSED_ALERTS = "plugins/calmer/skills/calmer/scripts/core/worktrees/closed-alerts.mjs";
const ADOPT = "plugins/calmer/skills/calmer/scripts/core/worktrees/adopt.mjs";
const WORKTREES_COMMAND = "plugins/calmer/skills/calmer/scripts/commands/worktrees.mjs";

const ONE_BRANCH_TEST = "tests/worktrees/one-branch.test.mjs";
const COPY_SYMLINK_TEST = "tests/worktrees/copy-symlink.test.mjs";
const REFNAME_TEST = "tests/worktrees/refname-verdict.test.mjs";
const SUBAGENT_TEST = "tests/worktrees/subagent-holder.test.mjs";
const NAMING_TEST = "tests/worktrees/work-naming.test.mjs";
const READINESS_TEST = "tests/worktrees/start-readiness.test.mjs";
const ALERTS_TEST = "tests/worktrees/list-alerts.test.mjs";
const SEAMS_TEST = "tests/worktrees/runtime-seams.test.mjs";
const DISPATCHER_TEST = "tests/seams/compose-dispatcher.test.mjs";
const PACK_TEST = "tests/worktrees/reused-pack.test.mjs";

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
  { id: "m590-work-names-the-branch-after-the-key", mutant: "M590", defect: "the runtime sets no branch renderer, so work names the branch after the lower-cased key and ignores naming.branch, the type and the title", killedBy: [killer(NAMING_TEST, "work renders the branch name from naming.branch with --type and --title")], edits: [swap(RUNTIME, "branchFor: ctx.branchFor ?? branchRenderer(config),", "branchFor: ctx.branchFor,")] },
  { id: "m591-a-weak-issue-starts-under-block", mutant: "M591", defect: "work ignores the refusal of the readiness check, so under readiness.mode block a low-scoring issue or brief still gets a lease", killedBy: [killer(READINESS_TEST, "block mode refuses a low-scoring issue before any claim or lease"), killer(READINESS_TEST, "block mode scores a --brief-file start and refuses a weak brief before any lease")], edits: [swap(WORK, "if (ready.refused !== undefined) return fail(EXIT.notReady, ...ready.refused);", "if (false) return fail(EXIT.notReady, ...ready.refused);")] },
  { id: "m592-worktrees-add-picks-one-of-two-keys", mutant: "M592", defect: "worktrees add does not stop when a branch name holds two keys, so it files the worktree under a key the user did not choose", killedBy: [killer(NAMING_TEST, "worktrees add refuses a branch name that holds two keys until --key says which")], edits: [swap(WORKTREES_COMMAND, "if (found.state === \"ambiguous\") return { failure:", "if (false) return { failure:")] },
  { id: "m593-adopt-picks-one-of-two-keys", mutant: "M593", defect: "adopt does not stop when the branch of a worktree holds two keys, so it takes over a lease for a key the user did not name", killedBy: [killer(NAMING_TEST, "adopt refuses a worktree whose branch name holds two keys and names both")], edits: [swap(ADOPT, "found.state === \"ambiguous\" && found.keys.includes(key)", "false")] },
  { id: "m594-a-finished-pull-request-raises-no-alert", mutant: "M594", defect: "worktrees list raises no alert for a held lease whose pull request is merged or closed, so a finished piece of work keeps its lease unnoticed", killedBy: [killer(ALERTS_TEST, "a held lease whose pull request is merged or closed raises an alert")], edits: [swap(CLOSED_ALERTS, "if (FINISHED_PULL.has(pull?.state)) alerts.push(", "if (false) alerts.push(")] },
  { id: "m595-a-closed-issue-raises-no-alert", mutant: "M595", defect: "worktrees list raises no alert for a held lease whose issue is closed, so work on a closed issue keeps its lease unnoticed", killedBy: [killer(ALERTS_TEST, "a held lease whose issue is closed raises an alert")], edits: [swap(CLOSED_ALERTS, "if (issue?.state === \"CLOSED\") alerts.push(", "if (false) alerts.push(")] },
  { id: "m596-the-warn-lines-are-dropped", mutant: "M596", defect: "work starts a low-scoring issue under readiness.mode warn without listing the failing points, so the warning mode warns about nothing", killedBy: [killer(READINESS_TEST, "warn mode, the default, starts a low-scoring issue and lists the failing points before the lease")], edits: [swap(START_READINESS, "return { lines: decideStart({ mode: \"warn\", result: subject.result }).lines };", "return GO;")] },
  { id: "m597-the-key-pattern-is-read-at-start", mutant: "M597", defect: "runtimeOf reads naming.key_pattern when it builds the runtime instead of when a command asks for the key, so a corrupt layer stops commands that read no key", killedBy: [killer(DISPATCHER_TEST, "commands that read no key of the layer run on a corrupt layer and leave it alone")], edits: [swap(RUNTIME, "get keyPattern() { return ctx.keyPattern ?? config(\"naming.key_pattern\") ?? undefined; },", "keyPattern: ctx.keyPattern ?? config(\"naming.key_pattern\") ?? undefined,")] },
  { id: "m598-the-login-is-read-at-start", mutant: "M598", defect: "runtimeOf reads the gh login when it builds the runtime instead of when a command asks for it, so every command pays for a login that most never use", killedBy: [killer(SEAMS_TEST, "the gh login is read from the context only when a command asks for it")], edits: [swap(RUNTIME, "get login() { return ctx.login; },", "login: ctx.login,")] },
  { id: "m599-a-held-key-prints-no-context-pack", mutant: "M599", defect: "work finds a key that the session already holds and prints the lease lines without the context pack, so a second work gives the agent no brief and drops --brief-file", killedBy: [killer(PACK_TEST, "a second work of a held key in the same session reuses the lease and prints the context pack again"), killer(PACK_TEST, "a reused lease hands the --brief-file path to the context pack")], edits: [swap(WORK, "const pack = await packLinesOf(kit, { key, path: head.path, briefFile });", "const pack = [];")] },
  { id: "doctor-says-ok-for-a-root-that-overlaps-the-home", mutant: "M811", defect: "the doctor does not compare the root in use with the Calmer home, so a recorded root that is the home, lies inside it or holds it is an ok line", killedBy: [killer("tests/worktrees/doctor-checks.test.mjs", "D895: doctorChecks fails a recorded worktrees root that is the Calmer home, lies inside it or holds it")], edits: [swap("plugins/calmer/skills/calmer/scripts/core/doctor-checks/worktrees-leases.mjs", "worktreesRootOverlap(home, root) !== null", "false")] },
  { id: "doctor-fails-every-worktrees-root", mutant: "M812", defect: "the doctor reads the verdict null as an overlap, so the legacy worktrees folder of the home and a folder beside the home are fail lines", killedBy: [killer("tests/worktrees/doctor-checks.test.mjs", "D895: doctorChecks keeps the legacy folder of the home and a folder beside the home ok")], edits: [swap("plugins/calmer/skills/calmer/scripts/core/doctor-checks/worktrees-leases.mjs", "worktreesRootOverlap(home, root) !== null", "worktreesRootOverlap(home, root) !== undefined")] },
];
