import { shippedTables } from "./option-tables.mjs";
import { deny } from "./reasons.mjs";
import { envOptionsInFront, everyGitReading, exportedVars, gitReadings, hasNamed, valueOf, varsInFront } from "./rows-kit.mjs";

const FORCE_NAMES = ["force", "force-with-lease", "force-if-includes"];
const HOOK_VERBS = ["commit", "push", "merge", "rebase", "pull", "am"];
const HOOKS_OFF_KEYS = new Set(["core.hookspath", "extensions.worktreeconfig", "include.path"]);
const HOOKS_OFF_SECTIONS = new Set(["core", "extensions", "include"]);
const HOOK_MANAGER_WORDS = new Set(["HUSKY", "SKIP"]);
const SETTINGS_WORD = /^(?:GIT_CONFIG_PARAMETERS|GIT_CONFIG_COUNT|GIT_CONFIG_KEY_\d+|GIT_CONFIG_VALUE_\d+|GIT_CONFIG_GLOBAL|GIT_CONFIG_SYSTEM|GIT_CONFIG_NOSYSTEM|GIT_DIR|GIT_COMMON_DIR|GIT_WORK_TREE|HOME|XDG_CONFIG_HOME)$/;
const GIT_ONLY_OPTIONS = ["-c", "--config-env", "--git-dir", "--work-tree", "--namespace", "--exec-path"];

const SENTENCES = {
  forcePush: "This would overwrite sent history on GitHub by force, however it is written: a force option, a shortened force option such as --force-w, or a plus sign before the branch name. Other people's work can be lost and it cannot be undone.",
  skipChecks: "This would skip the checks that git runs before a commit or a push, however it is written: the no-verify option or a shortened form such as --no-veri, the short -n on a commit, a git setting for another hooks folder, or HUSKY=0 or SKIP=... in front of the command.",
  emptyCommit: "An empty commit has no changes. It is often used to restart automatic checks, which uses shared test time and hides why they failed.",
  gitOption: "This git call starts with an option that changes what git does before the command starts. Only -C <dir>, --no-pager (-P) and --no-optional-locks may come before the command. Take out the others and send the call again; a harmless option such as -c color.ui=never is denied too.",
  gitEnvWord: "This git call starts with a variable such as GIT_CONFIG_COUNT, GIT_DIR or HOME, or with an option of env, that changes what git sees before the command starts. Take it out and send the call again; only plain VAR=value words of env pass.",
};

const isForce = (command) => hasNamed(command, ...FORCE_NAMES) || command.operands.some((word) => valueOf(word).startsWith("+"));

function writesHooksOff(config) {
  if (config === undefined || config === null) return false;
  if (config.action === "set" || config.action === "unset") return config.key !== null && (HOOKS_OFF_KEYS.has(config.key) || config.key.startsWith("includeif."));
  if (config.action === "rename-section" || config.action === "remove-section") return config.sections.some((section) => HOOKS_OFF_SECTIONS.has(section) || section.startsWith("includeif"));
  return false;
}

function skipsChecks(unit, context) {
  for (const { segment, command } of gitReadings(unit)) {
    if (HOOK_VERBS.includes(command.verb) && hasNamed(command, "no-verify")) return true;
    if (command.verb === "config" && writesHooksOff(command.config)) return true;
    if (varsInFront(unit, segment, context).some((variable) => HOOK_MANAGER_WORDS.has(variable.name))) return true;
  }
  return exportedVars(unit).some((variable) => HOOK_MANAGER_WORDS.has(variable.name));
}

function changesWhatGitSees(unit, context) {
  const readings = gitReadings(unit);
  if (readings.some(({ segment }) => varsInFront(unit, segment, context).some((variable) => SETTINGS_WORD.test(variable.name)))) return true;
  if (exportedVars(unit).some((variable) => SETTINGS_WORD.test(variable.name))) return true;
  const options = readings.length > 0 ? envOptionsInFront(unit, context) : [];
  return options.some((option) => option !== "-S" && !option.startsWith("--split-string"));
}

const isGitOnlyOption = (word) => GIT_ONLY_OPTIONS.some((name) => word === name || word.startsWith(`${name}=`));

function namesGitBuiltin(command) {
  const { builtins } = shippedTables().git;
  return [command.verb, ...command.args.map(valueOf)].some((word) => builtins.has(word));
}

function startsWithOtherOption(command) {
  const others = command.global.other.map(valueOf);
  if (command.speculative !== true) return others.length > 0;
  return others.some(isGitOnlyOption) && namesGitBuiltin(command);
}

export const rows = [
  {
    id: "force-push",
    match: (unit) => (gitReadings(unit).some(({ command }) => command.verb === "push" && isForce(command)) ? deny("force-push", SENTENCES.forcePush) : null),
  },
  {
    id: "skip-checks",
    match: (unit, context) => (skipsChecks(unit, context) ? deny("skip-checks", SENTENCES.skipChecks) : null),
  },
  {
    id: "empty-commit",
    match: (unit) => (gitReadings(unit).some(({ command }) => command.verb === "commit" && hasNamed(command, "allow-empty")) ? deny("empty-commit", SENTENCES.emptyCommit) : null),
  },
  {
    id: "git-option",
    match: (unit) => (everyGitReading(unit).some(({ command }) => startsWithOtherOption(command)) ? deny("git-option", SENTENCES.gitOption) : null),
  },
  {
    id: "git-env-word",
    match: (unit, context) => (changesWhatGitSees(unit, context) ? deny("git-env-word", SENTENCES.gitEnvWord) : null),
  },
];
