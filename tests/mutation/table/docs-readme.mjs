const README = "README.md";
const CITED = "tests/docs/lib/cited.mjs";
const PROBLEMS = "tests/docs/lib/problems.mjs";

const README_TEST = "tests/docs/readme.test.mjs";
const CHECKS_TEST = "tests/docs/checks.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const README_CLEAN = killer(README_TEST, "the README raises no problem");
const CITED_COMMAND = killer(CHECKS_TEST, "a doc that cites a command that the CLI does not have is named with the command");
const TAG_AGE = killer(CHECKS_TEST, "docs that install from a tag older than the package version fail");

export const rows = [
  { id: "m201-the-readme-table-loses-a-sentence", mutant: "M201", defect: "the sentinel row of the README table of what Calmer writes no longer says that the sentinel holds no secret, so it differs from the generated table", killedBy: [README_CLEAN], edits: [swap(README, "One line with the path of your Calmer home. It holds no secret.", "One line with the path of your Calmer home.")] },
  { id: "m202-the-readme-drops-the-cleanup-first-line", mutant: "M202", defect: "the README no longer tells the user to run calmer cleanup before the uninstall commands, in the uninstall steps and in the residue list", killedBy: [README_CLEAN], edits: [swap(README, "Run `calmer cleanup` first. It removes", "Run `calmer doctor` first. It removes"), swap(README, "did not run `calmer cleanup` first", "did not run `calmer doctor` first")] },
  { id: "m203-the-guard-stops-checking-cited-commands", mutant: "M203", defect: "the docs guard no longer checks the calmer commands that a doc cites", killedBy: [CITED_COMMAND], edits: [swap(CITED, "[...commandProblems(text, forms), ...pathProblems(text, { bases: [root], exists: existsSync })]", "[...pathProblems(text, { bases: [root], exists: existsSync })]")] },
  { id: "m204-the-guard-reads-the-tag-age-backwards", mutant: "M204", defect: "the docs guard calls a docs tag that is newer than the package version stale and one that is older fine", killedBy: [TAG_AGE], edits: [swap(PROBLEMS, "left[at] < right[at]", "left[at] > right[at]")] },
];
