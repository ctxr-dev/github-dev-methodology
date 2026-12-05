import { test } from "node:test";
import { REAL_SCRIPT, decideProbes, runMutants, withoutRule } from "./lib/mutants-b-kit.mjs";

const WORKTREE = "/h/.calmer/worktrees/github.com/o/r/b";
const ALIASES = { ports: { readGitAliases: (dirs) => (dirs.includes("/h/work/repo2") ? "alias.ci commit --no-verify\n" : "") } };
const DENY = "rows-deny-git.mjs";
const CONFIG = "config-form.mjs";
const SUBCOMMANDS = 'new Set(["set", "unset", "get", "list", "rename-section", "remove-section", "edit"])';
const NO_HOOKS = "env -S 'git push --force origin main'";

const GROUPS = {
  M105: [
    ...decideProbes("deny", ["env -u HOME git commit -m x", "env -i PATH=$PATH git commit -m x", "env --unset=HOME git status"], undefined, "git-env-word"),
    ...decideProbes("deny", [NO_HOOKS, "env -S'git push --force origin main'"], undefined, "force-push"),
    ...withoutRule("decide", ["env TZ=UTC git status", "env LANG=C git status", "env -S 'git status'", "env --split-string='git status'"], "git-env-word"),
  ],
  M106: decideProbes("deny", ["git -C /h/work/repo2 ci -m x"], ALIASES, "skip-checks"),
  M107: [
    ...withoutRule("decide", ["git --version", "git --help", "git --version | cat"], "git-option"),
    ...decideProbes("deny", ["git -c core.hooksPath=/dev/null commit -m x", "git --exec-path=/tmp/x status"], undefined, "git-option"),
  ],
  M126: [
    ...decideProbes("deny", ["git config set core.hooksPath /dev/null", "git config unset core.hooksPath", "git config --rename-section x core", "git config rename-section x core", "git config remove-section includeIf.gitdir:x", "git config --global core.hooksPath /dev/null", "git config unset --all core.hooksPath"], undefined, "skip-checks"),
    ...withoutRule("decide", ["git config get core.hooksPath", "git config set user.name x", "git config --get core.hooksPath", "git config list"], "skip-checks"),
    ...decideProbes("ask", ["git config edit", "git config --edit"], undefined, "policy-files"),
    ...decideProbes("ask", ["git config set remote.origin.url u", "git config unset remote.origin.url", "git config remove-section remote.origin", "git config rename-section remote.origin remote.upstream", "git config --rename-section remote.origin x"], undefined, "remote-refs"),
  ],
  M136: [
    ...decideProbes("deny", ["/tmp/g -c core.hooksPath=/dev/null commit -m x", "./g --git-dir=/tmp/x status"], undefined, "git-option"),
    ...withoutRule("decide", ["make -C src test", "tar -c x.tar src"], "git-option"),
  ],
  M150: [
    ...decideProbes("deny", [`CALMER_HOME=/tmp/x node ${REAL_SCRIPT} contribute send --apply 1`, "env CALMER_GUARD=off ls", "CALMER_SECRETS=1 ls", "CALMER_GUARD=off git status", "CALMER_GUARD=off claude -p x"], undefined, "calmer-word"),
    ...decideProbes("ask", [`TZ=UTC git -C ${WORKTREE} commit --amend --reset-author --no-edit`]),
    ...withoutRule("decide", [`TZ=UTC git -C ${WORKTREE} commit --amend --reset-author --no-edit`, "TZ=UTC ls"], "git-env-word"),
  ],
};

const without = (name) => SUBCOMMANDS.replace(`"${name}", `, "").replace(`, "${name}"`, "");

const MUTANTS = [
  ["M105", "an option of env in front of git is let through", { file: DENY, from: 'return options.some((option) => option !== "-S" && !option.startsWith("--split-string"));', to: "return false;" }],
  ["M105", "env -S is not unwrapped", { file: "wrappers.mjs", from: 'if (spec.splitShort?.includes(text[j])) {', to: "if (false) {" }],
  ["M105", "a plain VAR=value word of env is denied", { file: DENY, from: "const SETTINGS_WORD = /^(?:GIT_CONFIG_PARAMETERS|", to: "const SETTINGS_WORD = /^(?:[A-Z]+|" }],
  ["M105", "a split string is an option of env that is denied", { file: DENY, from: 'option !== "-S" && !option.startsWith("--split-string")', to: "true" }],
  ["M106", "the alias lookup runs without the -C directory of the call", { file: "unwrap.mjs", from: "state.ports.readGitAliases?.(command.global.dirs.map((word) => word.value))", to: "state.ports.readGitAliases?.([])" }],
  ["M107", "git --version is read as a global option", { file: "commands.mjs", from: '} else if (GIT_VERB_FLAGS.has(text) || !text.startsWith("-") || text === "-") break;', to: '} else if (!text.startsWith("-") || text === "-") break;' }],
  ...["set", "unset", "edit", "rename-section"].map((name) => ["M126", `git config ${name} is not read as a subcommand`, { file: CONFIG, from: SUBCOMMANDS, to: without(name) }]),
  ["M126", "the legacy rename-section flag is not read", { file: CONFIG, from: '["rename-section", "rename-section"],\n  ["remove-section", "remove-section"],', to: '["remove-section", "remove-section"],' }],
  ["M126", "git config get is denied like a write", { file: DENY, from: 'if (config.action === "set" || config.action === "unset") return', to: 'if (config.action !== "list" && config.action !== "rename-section" && config.action !== "remove-section") return' }],
  ["M126", "git config set of any key is denied", { file: DENY, from: 'return config.key !== null && (HOOKS_OFF_KEYS.has(config.key) || config.key.startsWith("includeif."));', to: "return config.key !== null;" }],
  ["M126", "the remote row does not read the set subcommand", { file: "remote-refs.mjs", from: '["set", "unset", "remove-section"].includes(first)', to: '["unset", "remove-section"].includes(first)' }],
  ["M126", "the remote row does not read the rename-section subcommand", { file: "remote-refs.mjs", from: 'if (first === "rename-section") return rest.slice(0, 2);', to: "" }],
  ["M136", "the global-options row skips a call whose first word is not git", { file: DENY, from: 'match: (unit) => (everyGitReading(unit).some(({ command }) => startsWithOtherOption(command)) ? deny("git-option") : null),', to: 'match: (unit) => (gitReadings(unit).some(({ command }) => startsWithOtherOption(command)) ? deny("git-option") : null),' }],
  ["M150", "the Calmer variables are judged only in front of git and a client", { file: "rows-deny-calmer.mjs", from: "segment.program !== null && segment.vars.some", to: '["git", "claude", "codex", "omp"].includes(segment.program?.name) && segment.vars.some' }],
  ["M150", "a variable that git does not read is denied", { file: DENY, from: "const SETTINGS_WORD = /^(?:GIT_CONFIG_PARAMETERS|", to: "const SETTINGS_WORD = /^(?:TZ|GIT_CONFIG_PARAMETERS|" }],
];

runMutants(test, GROUPS, MUTANTS);
