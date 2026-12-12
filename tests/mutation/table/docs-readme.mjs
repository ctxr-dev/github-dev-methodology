const README = "README.md";
const CITED = "tests/docs/lib/cited.mjs";
const PROBLEMS = "tests/docs/lib/problems.mjs";

const README_TEST = "tests/docs/readme.test.mjs";
const CHECKS_TEST = "tests/docs/checks.test.mjs";
const MASKING_TEST = "tests/docs/masking-limits.test.mjs";
const DOCTOR_LIMITS = "plugins/calmer/skills/calmer/scripts/core/doctor/limits.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });
const LINES_TEST = "tests/docs/cleanup-init-lines.test.mjs";

const README_CLEAN = killer(README_TEST, "the README raises no problem");
const CITED_COMMAND = killer(CHECKS_TEST, "a doc that cites a command that the CLI does not have is named with the command");
const TAG_AGE = killer(CHECKS_TEST, "docs that install from a tag older than the package version fail");

export const rows = [
  { id: "m210-the-readme-table-loses-a-sentence", mutant: "M210", defect: "the sentinel row of the README table of what Calmer writes no longer says that the sentinel holds no secret, so it differs from the generated table", killedBy: [README_CLEAN], edits: [swap(README, "One line with the path of your Calmer home. It holds no secret.", "One line with the path of your Calmer home.")] },
  { id: "m211-the-readme-drops-the-cleanup-first-line", mutant: "M211", defect: "the README no longer tells the user to run calmer cleanup before the uninstall commands, in the uninstall steps and in the residue list", killedBy: [README_CLEAN], edits: [swap(README, "Run `calmer cleanup` first. It removes", "Run `calmer doctor` first. It removes"), swap(README, "Run `calmer cleanup` first, then delete the folder", "Run `calmer doctor` first, then delete the folder")] },
  { id: "m212-the-guard-stops-checking-cited-commands", mutant: "M212", defect: "the docs guard no longer checks the calmer commands that a doc cites", killedBy: [CITED_COMMAND], edits: [swap(CITED, "[...commandProblems(text, forms), ...pathProblems(text, { bases: [root], exists: existsSync })]", "[...pathProblems(text, { bases: [root], exists: existsSync })]")] },
  { id: "m213-the-guard-reads-the-tag-age-backwards", mutant: "M213", defect: "the docs guard calls a docs tag that is newer than the package version stale and one that is older fine", killedBy: [TAG_AGE], edits: [swap(PROBLEMS, "left[at] < right[at]", "left[at] > right[at]")] },
  { id: "m1173-the-readme-drops-the-claude-failed-call-limit", mutant: "M1173", defect: "the README no longer says that the output of a failed call is not masked on Claude Code", killedBy: [killer(MASKING_TEST, "RV-800: the output of a failed call is not masked on Claude Code, in the README and in doctor on a machine with Claude Code only")], edits: [swap(README, "The output of a failed call is not masked on Claude Code, because its failed-call hook can add text but cannot replace the output.", "The output of a failed call is masked on Claude Code.")] },
  { id: "m1174-the-readme-says-codex-masks-a-result", mutant: "M1174", defect: "the README says that Codex hooks mask every result instead of none", killedBy: [killer(MASKING_TEST, "RV-802: the README says that Codex hooks mask no result")], edits: [swap(README, "Codex hooks mask no result, so shell, patch and MCP output reaches the model as it is.", "Codex hooks mask every result.")] },
  { id: "m1175-doctor-stops-stating-the-claude-failed-call-limit", mutant: "M1175", defect: "doctor no longer lists the failed call of a client whose failed-call hook cannot replace the output, so the Claude limit line is gone", killedBy: [killer(MASKING_TEST, "RV-800: the output of a failed call is not masked on Claude Code, in the README and in doctor on a machine with Claude Code only")], edits: [swap(DOCTOR_LIMITS, "facts.failedCallMask !== true) lines.push(", "facts.failedCallMask === true) lines.push(")] },
  { id: "m1413-the-readme-says-cleanup-removes-the-pins", mutant: "M1413", defect: "the README says that calmer cleanup removes the pins under refs/calmer/pruned, which it never does", killedBy: [killer(LINES_TEST, "RV-885: README.md holds the approved line"), killer(README_TEST, "R2-SU-1: a README that says cleanup removes the leases and the pins fails, and one that says it never removes the pins passes")], edits: [swap(README, "It never removes the pins under", "It removes the pins under")] },
  { id: "m1414-the-readme-says-terminal-init-asks-the-questions", mutant: "M1414", defect: "the README says that the terminal run of calmer init asks short questions and saves three places, which only the agent in the client does", killedBy: [killer(LINES_TEST, "RV-887: README.md holds the approved line"), killer(README_TEST, "R2-SU-6: a README that says the terminal run asks short questions fails")], edits: [swap(README, "In the terminal it sets up your Calmer home and the folder for your working copies, and it asks for your yes where it needs one.", "It asks short questions and saves your answers in three places.")] },
  { id: "m1622-the-readme-offer-says-the-copy-lives-under-the-calmer-home", mutant: "M1622", defect: "the README offer line says that the separate copy is under ~/.calmer and that nothing else is written outside it, although the worktree lives in the folder for working copies (D852)", killedBy: [killer(README_TEST, "R3-SU-3 and D852: the README offer names the folder for working copies and not only ~/.calmer, and the old offer text fails")], edits: [swap(README, "I would work in a separate copy in the folder for your working copies, and I write nothing else outside ~/.calmer, so your own projects stay untouched.", "I would work in a separate copy under ~/.calmer, so your own projects stay untouched.")] },
];
