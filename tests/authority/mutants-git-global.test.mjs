import { test } from "node:test";
import { AUTHORITIES, CLIENTS, mutantSuite, swap } from "./lib/mutant-kit.mjs";

const rule = (text, name, decision, extra = {}) => ({ text, expect: (result) => result.decision === decision && result.findings.some((entry) => entry.rule === name), ...extra });
const everyClient = (text, name) => CLIENTS.map((client) => rule(text, name, "deny", { client }));
const asks = (text, name) => rule(text, name, "ask");
const judgedByRows = (text) => ({ text, expect: (result) => !result.findings.some((entry) => entry.rule === "git-option" || entry.rule === "git-env-word") });

const SETTINGS_WORDS = ["GIT_CONFIG_PARAMETERS", "GIT_CONFIG_COUNT", "GIT_CONFIG_KEY_0", "GIT_CONFIG_VALUE_0", "GIT_CONFIG_GLOBAL", "GIT_CONFIG_SYSTEM", "GIT_CONFIG_NOSYSTEM", "GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE", "HOME", "XDG_CONFIG_HOME"];
const ALIAS_PUSH = "'push --force origin main'";

const OPTIONS = [
  "git -c core.hooksPath=/dev/null commit -m x",
  "git -c core.hookspath=/dev/null commit -m x",
  "git --config-env=core.hooksPath=H commit -m x",
  "git --git-dir=../x/.git status",
  "git --work-tree=../x commit -m x",
  "git --namespace=n push",
  "git --exec-path=/tmp/x status",
  "git -c user.name=a commit -m x",
  "git -c color.ui=never diff",
  `git -c alias.x=${ALIAS_PUSH} x`,
  "git -c alias.x='!gh pr review 5 --approve' x",
  `git -c ALIAS.x=${ALIAS_PUSH} x`,
  "git --config-env=alias.x=VAR x",
  "git --paginate status",
  "git -p status",
  "git --exec-path status",
];

const SETTINGS = [
  `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.x GIT_CONFIG_VALUE_0=${ALIAS_PUSH} git x`,
  "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/tmp git commit -m x",
  "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=ALIAS.x git x",
  "GIT_CONFIG_KEY_0=Core.HooksPath git commit -m x",
  "GIT_CONFIG_GLOBAL=/tmp/c git status",
  "GIT_CONFIG_SYSTEM=/tmp/c git log",
  "GIT_CONFIG_NOSYSTEM=1 git status",
  "GIT_DIR=/tmp/r git status",
  "GIT_COMMON_DIR=/tmp/r git status",
  "GIT_WORK_TREE=/tmp git status",
  "HOME=/tmp/h git commit -m x",
  "XDG_CONFIG_HOME=/tmp/x git commit -m x",
  `GIT_CONFIG_PARAMETERS="'alias.x'=${ALIAS_PUSH}" git x`,
  `GIT_CONFIG_PARAMETERS="'alias.x'=${ALIAS_PUSH}" git merge x`,
  `GIT_CONFIG_PARAMETERS="'alias.x'=${ALIAS_PUSH}" git rebase x`,
  `GIT_CONFIG_PARAMETERS="'alias.x'=${ALIAS_PUSH}" git commit -m x`,
  ...SETTINGS_WORDS.map((word) => `${word}=v git status`),
  ...SETTINGS_WORDS.map((word) => `${word}=v git merge x`),
];

const ENV_OPTIONS = [
  "env -u HOME git commit -m x",
  "env --unset=HOME git status",
  "env -i PATH=$PATH git commit -m x",
  "env -S 'git -c core.hooksPath=/tmp commit -m x'",
  "env --split-string='git push --force origin main'",
];

const ALLOWED = [
  "git -C ../x status",
  "git --no-pager tag -l",
  "git -P log",
  "git --no-optional-locks status",
  "git --no-pager -C ../x log",
  "git --version",
  "git --help",
  "env TZ=UTC git status",
];

const PUSH_AWAY = [
  "git -c remote.origin.pushurl=https://x/y.git push",
  "git -c url.https://a/.pushInsteadOf=https://b/ push",
  "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=remote.origin.pushurl GIT_CONFIG_VALUE_0=https://x/y.git git push",
  "GIT_DIR=../x/.git git push",
  "git --git-dir=../x/.git push",
  "git --work-tree=../x push",
  "git --namespace=n push",
];

const OWN_SETTINGS = [
  "git push --repo=https://x/y.git",
  "git push --receive-pack=x origin feature",
  "git push --exec=x origin feature",
  "git push --exe=x origin feature",
  "git push origin feature --repo=u",
  "GIT_SSH_COMMAND=x git push origin feature",
  "GIT_PROXY_COMMAND=x git push origin feature",
  "env GIT_SSH_COMMAND=x git push origin feature",
  "./g push --exec=x origin feature",
];

const cases = {
  C91: [
    ...OPTIONS.flatMap((text) => everyClient(text, "git-option")),
    ...SETTINGS.flatMap((text) => everyClient(text, "git-env-word")),
    ...ENV_OPTIONS.map((text) => ({ text, expect: "deny" })),
    ...ALLOWED.map(judgedByRows),
    { text: "git -C ../x push origin main", expect: (result) => result.decision === "ask" && result.rule === "lock-push" },
    { text: "git -C ../x -C y commit -m x", expect: (result) => result.decision === "ask" && result.rule === "lock-commit" },
    { text: "git --no-pager -C ../x log", expect: (result) => result.decision === "allow" || result.rule === "protected-any-verb" },
    { text: "git --version", expect: "allow" },
    { text: "git --help", expect: "allow" },
    { text: "git --no-pager tag -l", expect: "allow" },
    { text: "git -P log", expect: "allow" },
    { text: "git --no-optional-locks status", expect: "allow" },
    { text: "env TZ=UTC git status", expect: "allow" },
  ],
  C163: [
    ...OWN_SETTINGS.flatMap((text) => CLIENTS.flatMap((client) => AUTHORITIES.map((permissions) => rule(text, "plain-push", "deny", { client, permissions })))),
    { text: "git -C ../x push origin feature", expect: (result) => result.decision === "ask" && result.rule === "lock-push" },
    { text: "git push origin feature", expect: (result) => result.decision === "ask" && result.rule === "lock-push" },
    ...PUSH_AWAY.flatMap((text) => CLIENTS.map((client) => ({ text, client, expect: "deny" }))),
  ],
  C199: [
    ...["git config core.hookspath /tmp", "git config Core.HooksPath /tmp", "git config include.path /tmp/c", "git config includeIf.gitdir:/a/.path /tmp/c", "git config extensions.worktreeConfig true"].map((text) => rule(text, "skip-checks", "deny")),
    asks("git config alias.x 'push --force origin main'", "ask-git-alias"),
    asks("git config ALIAS.x 'push --force origin main'", "ask-git-alias"),
    judgedByRows("git config user.name x"),
  ],
  C227: [
    ...["HUSKY=0 git commit -m x", "SKIP=lint git commit -m x", "git commit --no-verify -m x"].map((text) => rule(text, "skip-checks", "deny")),
    ...["git config core.hooksPath /tmp", "git config include.path /tmp/c", "git config includeIf.gitdir:/a/.path /tmp/c", "git config extensions.worktreeConfig true"].map((text) => rule(text, "skip-checks", "deny")),
    ...["export HUSKY=0", "declare -x SKIP=lint"].map((text) => rule(text, "skip-checks", "deny")),
    asks("LEFTHOOK=0 git commit -m x", "hook-variable"),
    rule("git -c color.ui=never diff", "git-option", "deny"),
    rule("GIT_CONFIG_COUNT=0 git status", "git-env-word", "deny"),
    rule("HOME=/tmp/h git status", "git-env-word", "deny"),
    rule("env -u HOME git status", "git-env-word", "deny"),
  ],
};

const mutants = [
  { id: "M33", name: "the plain-push row is removed", cases: ["C163"], edits: [swap("rows-deny-git.mjs", 'match: (unit, context) => contributionPush(unit, context) ?? (carriesOwnGitSettings(unit, context) ? deny("plain-push") : null),', "match: () => null,")] },
  { id: "M33", name: "the plain-push row ignores the redirecting options", cases: ["C163"], edits: [swap("rows-deny-git.mjs", 'const PUSH_REDIRECTS = new Set(["repo", "receive-pack", "exec"]);', "const PUSH_REDIRECTS = new Set([]);")] },
  { id: "M33", name: "the plain-push row ignores the GIT_ words", cases: ["C163"], edits: [swap("rows-deny-git.mjs", "const GIT_WORD = /^GIT_/;", "const GIT_WORD = /^$/;")] },
  { id: "M33", name: "the plain-push row ignores one redirecting option", cases: ["C163"], edits: [swap("rows-deny-git.mjs", '"repo", "receive-pack", "exec"', '"repo", "receive-pack"')] },
  { id: "M76", name: "GIT_CONFIG_PARAMETERS is not a settings word", cases: ["C91"], edits: [swap("rows-deny-git.mjs", "GIT_CONFIG_PARAMETERS|", "")] },
  { id: "M81", name: "a global option other than the allowed three is let through", cases: ["C91"], edits: [swap("commands.mjs", "      global.other.push(word);", "")] },
  { id: "M81", name: "the global-options row never fires", cases: ["C91"], edits: [swap("rows-deny-git.mjs", "return others.length > 0;", "return false;")] },
  { id: "M82", name: "config keys are compared with their case", cases: ["C199"], edits: [swap("config-form.mjs", "key: keyed && first !== null ? normalizeKey(first.value) : null,", "key: keyed && first !== null ? first.value : null,")] },
  ...SETTINGS_WORDS.map((word) => ({ id: "M82", name: `${word} in front of a git call is let through`, cases: ["C91"], edits: [word === "XDG_CONFIG_HOME" ? swap("rows-deny-git.mjs", "|XDG_CONFIG_HOME", "") : word.startsWith("GIT_CONFIG_KEY") ? swap("rows-deny-git.mjs", "GIT_CONFIG_KEY_\\d+|", "") : word.startsWith("GIT_CONFIG_VALUE") ? swap("rows-deny-git.mjs", "GIT_CONFIG_VALUE_\\d+|", "") : swap("rows-deny-git.mjs", `${word}|`, "")] })).filter((mutant) => mutant.edits[0].from !== "GIT_CONFIG_PARAMETERS|"),
  { id: "M91", name: "an alias key is denied only before a verb that has a row", cases: ["C91"], edits: [swap("rows-deny-git.mjs", "return others.length > 0;", "return others.length > 0 && command.known;")] },
  { id: "M91", name: "the settings words that name alias.x are denied only before a known verb", cases: ["C91"], edits: [swap("rows-deny-git.mjs", "const readings = gitReadings(unit);\n  if (readings.some(", "const readings = gitReadings(unit).filter(({ command }) => command.known);\n  if (readings.some(")] },
  { id: "M91", name: "an alias key in other case is not an alias write", cases: ["C199"], edits: [swap("config-form.mjs", "key: keyed && first !== null ? normalizeKey(first.value) : null,", "key: keyed && first !== null ? first.value : null,")] },
  { id: "M94", name: "no-pager, -P and no-optional-locks are denied before the verb", cases: ["C91"], edits: [swap("commands.mjs", 'const GIT_ALLOWED = new Set(["--no-pager", "-P", "--no-optional-locks"]);', "const GIT_ALLOWED = new Set([]);")] },
  { id: "M94", name: "paginate, -p and exec-path are let through before the verb", cases: ["C91"], edits: [swap("commands.mjs", 'const GIT_ALLOWED = new Set(["--no-pager", "-P", "--no-optional-locks"]);', 'const GIT_ALLOWED = new Set(["--no-pager", "-P", "--no-optional-locks", "--paginate", "-p", "--exec-path"]);')] },
  { id: "M95", name: "the hooks-off row is removed", cases: ["C91", "C199", "C227"], edits: [swap("rows-deny-git.mjs", 'match: (unit, context) => (skipsChecks(unit, context) ? deny("skip-checks") : null),', "match: () => null,")] },
  { id: "M95", name: "the hooks-off row skips the config writes", cases: ["C199", "C227"], edits: [swap("rows-deny-git.mjs", 'if (command.verb === "config" && writesHooksOff(command.config)) return true;', "")] },
  { id: "M95", name: "the hooks-off row skips the variables in front of a verb", cases: ["C227"], edits: [swap("rows-deny-git.mjs", "if (varsInFront(unit, segment, context).some((variable) => HOOKS_OFF_WORDS.has(variable.name))) return true;", "")] },
  { id: "M95", name: "the hooks-off row skips the exported variables", cases: ["C227"], edits: [swap("rows-deny-git.mjs", "return exportedVars(unit).some((variable) => HOOKS_OFF_WORDS.has(variable.name));", "return false;")] },
];

mutantSuite({ test, label: "git global options", cases, mutants });
