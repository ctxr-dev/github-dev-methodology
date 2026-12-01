const LINT = "plugins/calmer/skills/calmer/scripts/core/prose-claims/lint.mjs";
const LINT_TEST = "tests/surfaces/prose-lint.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const RAW_READ = killer(LINT_TEST, "a raw read of review threads, reviews, comments or a failing log fails");

const COMMENTS_FLAG = "  /\\bgh\\s+pr\\s+view\\b[^\\n]*--comments\\b/,";
const API_PATH = "  /\\bgh\\s+api\\b[^\\n]*\\/(?:comments|reviews)(?=[\\s\"'`?]|$)/,";
const THREADS_QUERY = "  /\\breviewThreads\\b/,";
const LOG_FLAG = "  /\\bgh\\s+run\\s+view\\b[^\\n]*--log/,";

export const rows = [
  { id: "m58-the-repo-rule-misses-the-comments-flag", mutant: "M58", defect: "the repo rule does not see gh pr view with --comments as a raw read of review text", killedBy: [RAW_READ], edits: [swap(LINT, COMMENTS_FLAG, COMMENTS_FLAG.replace("--comments", "--commentz"))] },
  { id: "m58-the-repo-rule-misses-a-reviews-path", mutant: "M58", defect: "the repo rule does not see a gh api path that ends in reviews as a raw read", killedBy: [RAW_READ], edits: [swap(LINT, API_PATH, API_PATH.replace("(?:comments|reviews)", "(?:comments)"))] },
  { id: "m58-the-repo-rule-misses-the-thread-query", mutant: "M58", defect: "the repo rule does not see a GraphQL read of reviewThreads as a raw read", killedBy: [RAW_READ], edits: [swap(LINT, THREADS_QUERY, "  /\\breviewThreadz\\b/,")] },
  { id: "m58-the-repo-rule-misses-a-raw-log-read", mutant: "M58", defect: "the repo rule does not see gh run view with --log as a raw read of a failing log", killedBy: [RAW_READ], edits: [swap(LINT, LOG_FLAG, LOG_FLAG.replace("--log", "--logz"))] },
];
