const LINT = "plugins/calmer/skills/calmer/scripts/core/prose-claims/lint.mjs";
const LINT_TEST = "tests/surfaces/prose-lint.test.mjs";
const SURFACES = "plugins/calmer/skills/calmer/scripts/commands/validate-release/skill-surfaces.mjs";
const SURFACES_TEST = "tests/surfaces/checks.test.mjs";
const HELP = "plugins/calmer/skills/calmer/scripts/commands/help.mjs";
const HELP_TEST = "tests/surfaces/help.test.mjs";
const SKILL_TEST = "tests/surfaces/skill.test.mjs";
const SKILL_MD = "plugins/calmer/skills/calmer/SKILL.md";
const ROUND_MD = "plugins/calmer/skills/calmer/references/review-round.md";
const META_TEST = "tests/surfaces/meta-readers.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const RAW_READ = killer(LINT_TEST, "a raw read of review threads, reviews, comments or a failing log fails");
const COMMIT_RULE = killer(LINT_TEST, "a commit message goes in -m or -F and never in a heredoc or a live substitution");
const SURFACE_SHORTCUT = killer(SURFACES_TEST, "never replaces surfaces none or all three");
const HELP_PROMISE = killer(HELP_TEST, "help --all lists every everyday form");
const HELP_DESCRIPTION = killer(META_TEST, "the help command has its description");

const COMMENTS_FLAG = "  /\\bgh\\s+pr\\s+view\\b[^\\n]*--comments\\b/,";
const JSON_FIELDS = "  /\\bgh\\s+pr\\s+view\\b[^\\n]*--json[= ]\\S*\\b(?:comments|reviews|latestReviews)\\b/,";
const API_PATH = "  /\\bgh\\s+api\\b[^\\n]*\\/(?:comments|reviews)(?:\\/[^\\s\"'`?/]+)?(?=[\\s\"'`?]|$)/,";
const ACTIONS_LOG = "  /\\bgh\\s+api\\b[^\\n]*\\/actions\\/[^\\s\"'`?]*\\/logs(?=[\\s\"'`?]|$)/,";
const THREADS_QUERY = "  /\\breviewThreads\\b/,";
const LOG_FLAG = "  /\\bgh\\s+run\\s+view\\b[^\\n]*--log/,";
const COMMIT_PATTERN = "const COMMIT = new RegExp(String.raw`\\bgit\\s+(?:(?:${GIT_OPTION_WITH_VALUE}|${GIT_FLAG})\\s+)*commit\\b(.*)$`);";

const SKIP_START = "if (declaresAll(meta.surfaces)) continue;";
const SKIP_LINE = SKIP_START;
const DECLARATION = "function uncoveredProblems({ metas, declaresAll }) {";
const CALL = "...uncoveredProblems({ metas, declaresAll }),";

const skipBy = (parameter, skip) => [
  swap(SURFACES, DECLARATION, `function uncoveredProblems({ metas, declaresAll, ${parameter} }) {`),
  swap(SURFACES, SKIP_START, `if (${skip} || declaresAll(meta.surfaces)) continue;`),
  swap(SURFACES, CALL, `...uncoveredProblems({ metas, declaresAll, ${parameter} }),`),
];

export const rows = [
  { id: "m58-the-repo-rule-misses-the-comments-flag", mutant: "M58", defect: "the repo rule does not see gh pr view with --comments as a raw read of review text", killedBy: [RAW_READ], edits: [swap(LINT, COMMENTS_FLAG, COMMENTS_FLAG.replace("--comments", "--commentz"))] },
  { id: "m58-the-repo-rule-misses-a-reviews-path", mutant: "M58", defect: "the repo rule does not see a gh api path that ends in reviews as a raw read", killedBy: [RAW_READ], edits: [swap(LINT, API_PATH, API_PATH.replace("(?:comments|reviews)", "(?:comments)"))] },
  { id: "m58-the-repo-rule-misses-the-thread-query", mutant: "M58", defect: "the repo rule does not see a GraphQL read of reviewThreads as a raw read", killedBy: [RAW_READ], edits: [swap(LINT, THREADS_QUERY, "  /\\breviewThreadz\\b/,")] },
  { id: "m58-the-repo-rule-misses-a-raw-log-read", mutant: "M58", defect: "the repo rule does not see gh run view with --log as a raw read of a failing log", killedBy: [RAW_READ], edits: [swap(LINT, LOG_FLAG, LOG_FLAG.replace("--log", "--logz"))] },
  { id: "m317-the-commit-rule-skips-a-commit-behind-git-options", mutant: "M317", defect: "the commit rule does not see a commit that comes after a git option such as -C, -c or --no-pager, so a message-less commit passes", killedBy: [COMMIT_RULE], edits: [swap(LINT, COMMIT_PATTERN, "const COMMIT = new RegExp(String.raw`\\bgit\\s+commit\\b(.*)$`);")] },
  { id: "m317-the-commit-rule-reads-a-git-option-as-the-message", mutant: "M317", defect: "the commit rule looks for -m, -F or -C in the whole line, so git -C wt commit with no message counts as a commit that has one", killedBy: [COMMIT_RULE], edits: [swap(LINT, "MESSAGE_FLAG.test(afterCommit)", "MESSAGE_FLAG.test(line)")] },
  { id: "m317-the-commit-rule-reads-the-next-command-as-the-message", mutant: "M317", defect: "the commit rule looks for a message flag after the next command of the line, so git commit followed by git tag -m counts as a commit that has a message", killedBy: [COMMIT_RULE], edits: [swap(LINT, "?.split(NEXT_COMMAND, 1)[0]", "")] },
  { id: "m318-the-surface-check-skips-a-hidden-command", mutant: "M318", defect: "the surface check lets a command that sets hidden skip the three surfaces, so it can ship on one client only", killedBy: [SURFACE_SHORTCUT], edits: [swap(SURFACES, SKIP_LINE, "if (meta.hidden === true || declaresAll(meta.surfaces)) continue;")] },
  { id: "m318-the-surface-check-skips-a-user-command", mutant: "M318", defect: "the surface check lets a user command skip the three surfaces by the first word of its name, so it can ship on one client only", killedBy: [SURFACE_SHORTCUT], edits: skipBy("userCommands", "userCommands.includes(name.split(\"-\")[0])") },
  { id: "m318-the-surface-check-skips-a-command-by-its-name", mutant: "M318", defect: "the surface check lets a command whose name is on the no-surface list skip the three surfaces, so drift or secrets can ship on one client only", killedBy: [SURFACE_SHORTCUT], edits: skipBy("noSurfaceWords", "noSurfaceWords.includes(name)") },
  { id: "m319-the-repo-rule-misses-the-latest-reviews-field", mutant: "M319", defect: "the repo rule does not see gh pr view with --json latestReviews as a raw read of review text", killedBy: [RAW_READ], edits: [swap(LINT, JSON_FIELDS, JSON_FIELDS.replace("(?:comments|reviews|latestReviews)", "(?:comments|reviews)"))] },
  { id: "m319-the-repo-rule-misses-an-actions-logs-path", mutant: "M319", defect: "the repo rule does not see a gh api path of the Actions logs of a job or a run as a raw read of a failing log", killedBy: [RAW_READ], edits: [swap(LINT, ACTIONS_LOG, ACTIONS_LOG.replace("\\/actions\\/", "\\/actionz\\/"))] },
  { id: "m319-the-repo-rule-misses-a-comment-or-review-by-id", mutant: "M319", defect: "the repo rule does not see a gh api path of one comment or one review by its id as a raw read of review text", killedBy: [RAW_READ], edits: [swap(LINT, API_PATH, API_PATH.replace("(?:\\/[^\\s\"'`?/]+)?", ""))] },
  { id: "m320-the-help-description-promises-every-command", mutant: "M320", defect: "the description of help says that help --all lists every command, but it lists only the everyday and the maintenance commands of the spec", killedBy: [HELP_PROMISE, HELP_DESCRIPTION], edits: [swap(HELP, "or the maintenance commands as well with --all", "or every command with --all")] },
  { id: "m572-the-tracker-section-allows-writes", mutant: "M572", defect: "the skill no longer tells the agent to stay read-only toward the tracker, so an agent may write to a tracker that the user's rules keep read-only", killedBy: [killer(SKILL_TEST, "the skill gives the agent the tracker rules")], edits: [swap(SKILL_MD, "Stay read-only toward the tracker unless the user's own rules say otherwise.", "Write to the tracker when it helps.")] },
  { id: "m572-the-tracker-section-retries-a-failed-login", mutant: "M572", defect: "the skill no longer tells the agent to ask the user to log in again when authentication fails, so an agent retries or works around a failed login", killedBy: [killer(SKILL_TEST, "the skill gives the agent the tracker rules")], edits: [swap(SKILL_MD, "stop and ask the user to log in again", "retry until it works")] },
  { id: "m572-the-round-reference-drops-the-claude-wrapper", mutant: "M572", defect: "the review round reference no longer documents the ScheduleWakeup wake wrapper of Claude Code", killedBy: [killer(SKILL_TEST, "the review round reference documents the three wake wrappers")], edits: [swap(ROUND_MD, "`ScheduleWakeup`", "a timer")] },
  { id: "m572-the-round-reference-promises-a-wake-command", mutant: "M572", defect: "the review round reference says that Calmer has a wake-up command, which the spec says is documented and not built", killedBy: [killer(SKILL_TEST, "the review round reference documents the three wake wrappers")], edits: [swap(ROUND_MD, "Calmer builds no wake-up command", "Calmer has a wake-up command")] },
  { id: "m853-the-split-surface-keeps-its-old-description", mutant: "M853", defect: "the surface table describes split with the text of the retired size-limit command, which the table keeps as a dead fallback of the generator", killedBy: [killer(SURFACES_TEST, "the description of a surface in the table is the description in the meta of its command")], edits: [swap("tests/surfaces/lib/surface-table.mjs", "groups the scenarios of a task into slices", "splits a big change into pull requests that fit the size limit")] },
  { id: "m1060-the-contribute-hint-joins-the-send-forms", mutant: "M1060", defect: "the hint of the contribute command shows send with --issue-only and --apply in one form, which the command refuses", killedBy: [killer("tests/surfaces/hint-flags.test.mjs", "every form of a surface hint names only flags that one form of the usage takes together")], edits: [swap("tests/surfaces/lib/surface-table.mjs", "send [--issue-only] --text-file <file> | send --apply <id>", "send [--issue-only] [--apply <id>]")] },
  { id: "m1464-a-command-opts-out-by-its-own-meta", mutant: "M1464", defect: "the surfaces check trusts the surfaces: none of any command meta, so a new command leaves the three surfaces by writing it", killedBy: [killer(SURFACES_TEST, "a command whose own meta says surfaces none and that is not on the list fails and names the command")], edits: [swap(SURFACES, "if (!NO_SURFACE_COMMANDS.includes(name)) problems.push(", "if (false) problems.push(")] },
  { id: "m1465-a-listed-command-that-is-gone-passes", mutant: "M1465", defect: "the list of commands without a surface keeps a name whose command no longer exists and the check says nothing", killedBy: [killer(SURFACES_TEST, "every command of the list passes, and a name of the list with no command or with surfaces in its meta fails")], edits: [swap(SURFACES, "if (!metas.has(name)) return [", "if (!metas.has(name)) return []; if (false) return [")] },
  { id: "m1466-a-listed-command-with-surfaces-passes", mutant: "M1466", defect: "the list of commands without a surface keeps a name whose meta declares surfaces and the check says nothing", killedBy: [killer(SURFACES_TEST, "every command of the list passes, and a name of the list with no command or with surfaces in its meta fails")], edits: [swap(SURFACES, 'metas.get(name).surfaces === "none" ? [] :', "true ? [] :")] },
  { id: "m1467-the-check-of-a-tree-ignores-the-list", mutant: "M1467", defect: "the surfaces check of a tree leaves the stale-list problems out of its result", killedBy: [killer(SURFACES_TEST, "the surfaces check of a tree reports a command that opts out by itself and a name of the list whose command is gone")], edits: [swap(SURFACES, "return [...problems, ...staleListProblems(metas)];", "return problems;")] },
  { id: "m1353-the-skill-calls-every-exit-3-a-wait", mutant: "M1353", defect: "the skill step for the watch says that exit 3 is only a wait, so an agent that gets an exit 3 on a red, a conflict or a stale approval calls the watch again instead of acting", killedBy: [killer(SKILL_TEST, "the skill and the round reference say that exit 3 is also the agent's own turn")], edits: [swap(SKILL_MD, "exit 3 is your own turn", "exit 3 is a wait")] },
  { id: "m1354-the-round-reference-returns-only-after-the-bound", mutant: "M1354", defect: "the review round reference says that the watch returns only after the bound, so an agent waits out the bound on its own turn", killedBy: [killer(SKILL_TEST, "the skill and the round reference say that exit 3 is also the agent's own turn")], edits: [swap(ROUND_MD, "It also returns at once with exit 3 when the next move is yours", "It never returns before the bound, even when the next move is yours")] },
  { id: "m1615-the-skill-hands-never-back-as-a-ready-message", mutant: "M1615", defect: "the skill merge step says that under never Calmer reports the pull request as ready, but the hook denies the command and the command refuses with exit 1", killedBy: [killer(SKILL_TEST, "the skill merge step says that never is denied by the hook")], edits: [swap(SKILL_MD, "Under `never` the hook denies it, and if it runs anyway it prints \"calmer: merging is switched off here\" and exits 1: the user merges the pull request.", "Under `never` it says the pull request is ready and the user merges.")] },
  { id: "m1616-the-skill-merges-scoped-out-of-scope-without-asking", mutant: "M1616", defect: "the skill merge step says that under scoped out of scope Calmer hands back, but the hook asks and the command merges on a yes", killedBy: [killer(SKILL_TEST, "the skill merge step says that never is denied by the hook")], edits: [swap(SKILL_MD, "under `scoped` out of scope the hook asks like `ask` and it merges on a yes", "out of scope it hands back")] },
  { id: "m1618-the-maintenance-reference-says-guard-on-restores-only-the-locks", mutant: "M1618", defect: "the maintenance reference says that guard on switches only the locks back on, so an agent tells the user that the secret checks are on again after guard on", killedBy: [killer(SKILL_TEST, "the maintenance reference says that guard on switches both the locks and the secret checks back on")], edits: [swap("plugins/calmer/skills/calmer/references/maintenance.md", "switches both the locks and the secret checks back on", "switches the locks back on")] },
];
