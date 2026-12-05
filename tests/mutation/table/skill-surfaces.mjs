const LINT = "plugins/calmer/skills/calmer/scripts/core/prose-claims/lint.mjs";
const LINT_TEST = "tests/surfaces/prose-lint.test.mjs";
const SURFACES = "plugins/calmer/skills/calmer/scripts/commands/validate-release/skill-surfaces.mjs";
const SURFACES_TEST = "tests/surfaces/checks.test.mjs";
const HELP = "plugins/calmer/skills/calmer/scripts/commands/help.mjs";
const HELP_TEST = "tests/surfaces/help.test.mjs";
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

const SKIP_START = "if (meta.surfaces === \"none\" ||";
const SKIP_LINE = "if (meta.surfaces === \"none\" || declaresAll(meta.surfaces)) continue;";
const DECLARATION = "function uncoveredProblems({ metas, declaresAll }) {";
const CALL = "...uncoveredProblems({ metas, declaresAll }),";

const skipBy = (parameter, skip) => [
  swap(SURFACES, DECLARATION, `function uncoveredProblems({ metas, declaresAll, ${parameter} }) {`),
  swap(SURFACES, SKIP_START, `if (${skip} || meta.surfaces === "none" ||`),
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
  { id: "m318-the-surface-check-skips-a-hidden-command", mutant: "M318", defect: "the surface check lets a command that sets hidden skip the three surfaces, so it can ship on one client only", killedBy: [SURFACE_SHORTCUT], edits: [swap(SURFACES, SKIP_LINE, "if (meta.surfaces === \"none\" || meta.hidden === true || declaresAll(meta.surfaces)) continue;")] },
  { id: "m318-the-surface-check-skips-a-user-command", mutant: "M318", defect: "the surface check lets a user command skip the three surfaces by the first word of its name, so it can ship on one client only", killedBy: [SURFACE_SHORTCUT], edits: skipBy("userCommands", "userCommands.includes(name.split(\"-\")[0])") },
  { id: "m318-the-surface-check-skips-a-command-by-its-name", mutant: "M318", defect: "the surface check lets a command whose name is on the no-surface list skip the three surfaces, so drift or secrets can ship on one client only", killedBy: [SURFACE_SHORTCUT], edits: skipBy("noSurfaceWords", "noSurfaceWords.includes(name)") },
  { id: "m319-the-repo-rule-misses-the-latest-reviews-field", mutant: "M319", defect: "the repo rule does not see gh pr view with --json latestReviews as a raw read of review text", killedBy: [RAW_READ], edits: [swap(LINT, JSON_FIELDS, JSON_FIELDS.replace("(?:comments|reviews|latestReviews)", "(?:comments|reviews)"))] },
  { id: "m319-the-repo-rule-misses-an-actions-logs-path", mutant: "M319", defect: "the repo rule does not see a gh api path of the Actions logs of a job or a run as a raw read of a failing log", killedBy: [RAW_READ], edits: [swap(LINT, ACTIONS_LOG, ACTIONS_LOG.replace("\\/actions\\/", "\\/actionz\\/"))] },
  { id: "m319-the-repo-rule-misses-a-comment-or-review-by-id", mutant: "M319", defect: "the repo rule does not see a gh api path of one comment or one review by its id as a raw read of review text", killedBy: [RAW_READ], edits: [swap(LINT, API_PATH, API_PATH.replace("(?:\\/[^\\s\"'`?/]+)?", ""))] },
  { id: "m320-the-help-description-promises-every-command", mutant: "M320", defect: "the description of help says that help --all lists every command, but it lists only the everyday and the maintenance commands of the spec", killedBy: [HELP_PROMISE, HELP_DESCRIPTION], edits: [swap(HELP, "or the maintenance commands as well with --all", "or every command with --all")] },
];
