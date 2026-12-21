import { contributionPush } from "./contribute-push.mjs";
import { shippedGuardData } from "./guard-shipped.mjs";
import { nestedClientOf } from "./hook-data.mjs";
import { shippedTables } from "./option-tables.mjs";
import { pushTransport } from "./patterns-git.mjs";
import { deny } from "./reasons.mjs";
import { envOptionsInFront, everyGitReading, exportedVars, ghReadings, gitReadings, hasNamed, segmentsOf, valueOf, varsInFront, withDescendants, wordsOf } from "./rows-kit.mjs";

const FORCE_NAMES = ["force", "force-with-lease", "force-if-includes"];
const HOOK_VERBS = ["commit", "push", "merge", "rebase", "pull", "am"];
const HOOKS_OFF_KEYS = new Set(["core.hookspath", "extensions.worktreeconfig", "include.path"]);
const HOOKS_OFF_SECTIONS = new Set(["core", "extensions", "include"]);
const HOOKS_OFF_WORDS = new Set(shippedGuardData().hookSwitches.hookManagers.filter((manager) => manager.verdict === "deny").map((manager) => manager.name));
const SETTINGS_WORD = /^(?:GIT_CONFIG_PARAMETERS|GIT_CONFIG_COUNT|GIT_CONFIG_KEY_\d+|GIT_CONFIG_VALUE_\d+|GIT_CONFIG_GLOBAL|GIT_CONFIG_SYSTEM|GIT_CONFIG_NOSYSTEM|GIT_DIR|GIT_COMMON_DIR|GIT_WORK_TREE|HOME|XDG_CONFIG_HOME)$/;
const GIT_ONLY_OPTIONS = ["-c", "--config-env", "--git-dir", "--work-tree", "--namespace", "--exec-path"];
const PUSH_REDIRECTS = new Set(["repo", "receive-pack", "exec"]);
const GIT_WORD = /^GIT_/;
const FORCE_SPELLINGS = new Set([...FORCE_NAMES, "f"]);
const EXPORT_PROGRAMS = new Set(["export", "declare", "typeset"]);

const spelledForce = (command) => command.options.some((option) => FORCE_SPELLINGS.has(option.base));
const isForce = (command) => hasNamed(command, ...FORCE_NAMES) || spelledForce(command) || command.operands.some((word) => valueOf(word).startsWith("+"));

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
    if (varsInFront(unit, segment, context).some((variable) => HOOKS_OFF_WORDS.has(variable.name))) return true;
  }
  return exportedVars(unit).some((variable) => HOOKS_OFF_WORDS.has(variable.name));
}

const standsAlone = (unit) => segmentsOf(unit).every((segment) => segment.program === null || EXPORT_PROGRAMS.has(segment.program.name));

function startsClient(unit) {
  const { hookSwitches } = shippedGuardData();
  return segmentsOf(unit).some((segment) => nestedClientOf(wordsOf(segment)[0] ?? "", hookSwitches) !== null);
}

const readsExport = (unit, context) => standsAlone(unit) || withDescendants(unit, context).some((member) => gitReadings(member).length > 0 || ghReadings(member).length > 0 || startsClient(member));

function changesWhatGitSees(unit, context) {
  const readings = gitReadings(unit);
  if (readings.some(({ segment }) => varsInFront(unit, segment, context).some((variable) => SETTINGS_WORD.test(variable.name)))) return true;
  if (exportedVars(unit).some((variable) => SETTINGS_WORD.test(variable.name)) && readsExport(unit, context)) return true;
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

const redirects = (option) => [...option.names, option.base].some((name) => PUSH_REDIRECTS.has(name));
const redirectsPush = (command) => command.options.some(redirects);

function carriesOwnGitSettings(unit, context) {
  return gitReadings(unit).some(({ segment, command }) => pushTransport(command) && (redirectsPush(command) || varsInFront(unit, segment, context).some((variable) => GIT_WORD.test(variable.name))));
}

export const rows = [
  {
    id: "force-push",
    match: (unit) => (gitReadings(unit).some(({ command }) => pushTransport(command) && isForce(command)) ? deny("force-push") : null),
  },
  {
    id: "skip-checks",
    match: (unit, context) => (skipsChecks(unit, context) ? deny("skip-checks") : null),
  },
  {
    id: "empty-commit",
    match: (unit) => (gitReadings(unit).some(({ command }) => command.verb === "commit" && hasNamed(command, "allow-empty")) ? deny("empty-commit") : null),
  },
  {
    id: "git-option",
    match: (unit) => (everyGitReading(unit).some(({ command }) => startsWithOtherOption(command)) ? deny("git-option") : null),
  },
  {
    id: "git-env-word",
    match: (unit, context) => (changesWhatGitSees(unit, context) ? deny("git-env-word") : null),
  },
  {
    id: "plain-push",
    match: (unit, context) => contributionPush(unit, context) ?? (carriesOwnGitSettings(unit, context) ? deny("plain-push") : null),
  },
];
