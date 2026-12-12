const GENERATOR = "tests/tools/gen/hook-wiring.mjs";
const WIRING_TEST = "tests/launcher/wiring.test.mjs";
const HOOKS_JSON = "plugins/calmer/hooks/hooks.json";
const CODEX_HOOKS_JSON = "plugins/calmer/hooks/codex-hooks.json";
const STAGE1_FILE = "plugins/calmer/omp/stage1.generated.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });
const GLOBALS_CLAUDE = killer("tests/launcher/fallback-globals.test.mjs", "claude under sh: with a broken plugin root the hook denies git and gh written with global options");
const GLOBALS_CODEX = killer("tests/launcher/fallback-globals.test.mjs", "codex under sh: with a broken plugin root the hook denies git and gh written with global options");
const GLOBALS_OMP = killer("tests/launcher/fallback-globals.test.mjs", "the OMP first stage denies git and gh written with global options, and lets the unlisted commands pass");
const STALE_CHECK = killer(WIRING_TEST, "every generated output exists and the staleness check names a stale one");
const OPTION_RUN = String.raw`([[:space:]]+-[^[:space:]]*([[:space:]]+[^-[:space:]][^[:space:]]*)*)*`;
const OPTION_RUN_JS = String.raw`(\\s+-\\S*(\\s+[^-\\s]\\S*)*)*`;
const GIT_PUSH_PAIR = `git${OPTION_RUN}[[:space:]]+push|`;
const GH_MERGE_PAIR = `gh${OPTION_RUN}[[:space:]]+pr${OPTION_RUN}[[:space:]]+merge|`;
const GIT_PUSH_PAIR_JS = `git${OPTION_RUN_JS}\\\\s+push|`;
const OVERFLOW_RULES = "git([[:space:]]+[^[:space:]]+){200,}|gh([[:space:]]+[^[:space:]]+){200,}|";
const OVERFLOW_RULES_JS = String.raw`git(\\s+\\S+){200,}|gh(\\s+\\S+){200,}|`;

export const rows = [
  { id: "m1495-claude-fallback-reads-git-push-only-when-the-words-are-adjacent", mutant: "M1495", defect: "the Claude fallback list matches git push only written with the two words next to each other, so git -C . push and git -c k=v push pass when the launcher is broken", killedBy: [GLOBALS_CLAUDE], edits: [swap(HOOKS_JSON, GIT_PUSH_PAIR, "git[[:space:]]+push|")] },
  { id: "m1495-claude-fallback-reads-gh-pr-merge-only-when-the-words-are-adjacent", mutant: "M1495", defect: "the Claude fallback list matches gh pr merge only written with the three words next to each other, so gh -R o/r pr merge 5 passes when the launcher is broken", killedBy: [GLOBALS_CLAUDE], edits: [swap(HOOKS_JSON, GH_MERGE_PAIR, "gh[[:space:]]+pr[[:space:]]+merge|")] },
  { id: "m1495-codex-fallback-reads-git-push-only-when-the-words-are-adjacent", mutant: "M1495", defect: "the Codex fallback list matches git push only written with the two words next to each other", killedBy: [GLOBALS_CODEX], edits: [swap(CODEX_HOOKS_JSON, GIT_PUSH_PAIR, "git[[:space:]]+push|")] },
  { id: "m1495-omp-first-stage-reads-git-push-only-when-the-words-are-adjacent", mutant: "M1495", defect: "the first stage of the OMP extension matches git push only written with the two words next to each other", killedBy: [GLOBALS_OMP], edits: [swap(STAGE1_FILE, GIT_PUSH_PAIR_JS, "git\\\\s+push|")] },
  { id: "m1495-the-generator-joins-the-words-of-a-git-or-gh-pair-without-the-option-run", mutant: "M1495", defect: "the generator builds a pair of git or gh with the plain space join, so the fallback lists it writes lose the option skip", killedBy: [STALE_CHECK], edits: [swap(GENERATOR, "OPTION_PROGRAMS.includes(words[0]) ? `${OPTION_RUN}${JOIN_SH}` : JOIN_SH", "JOIN_SH")] },
  { id: "m1496-claude-fallback-has-no-rule-for-a-git-call-too-long-to-read", mutant: "M1496", defect: "the Claude fallback list has no rule for a git or gh call with 200 words or more, so a call padded with options passes when the launcher is broken", killedBy: [GLOBALS_CLAUDE], edits: [swap(HOOKS_JSON, OVERFLOW_RULES, "")] },
  { id: "m1496-codex-fallback-has-no-rule-for-a-git-call-too-long-to-read", mutant: "M1496", defect: "the Codex fallback list has no rule for a git or gh call with 200 words or more", killedBy: [GLOBALS_CODEX], edits: [swap(CODEX_HOOKS_JSON, OVERFLOW_RULES, "")] },
  { id: "m1496-omp-first-stage-has-no-rule-for-a-git-call-too-long-to-read", mutant: "M1496", defect: "the first stage of the OMP extension has no rule for a git or gh call with 200 words or more", killedBy: [GLOBALS_OMP], edits: [swap(STAGE1_FILE, OVERFLOW_RULES_JS, "")] },
  { id: "m1496-the-generator-writes-no-rule-for-a-git-call-too-long-to-read", mutant: "M1496", defect: "the generator leaves the overflow rules out of the fallback list", killedBy: [STALE_CHECK], edits: [swap(GENERATOR, "listed: [...overflowRules, ...pairRules,", "listed: [...pairRules,")] },
];
