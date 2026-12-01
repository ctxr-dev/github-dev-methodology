import assert from "node:assert/strict";
import { test } from "node:test";
import { ASKING, AUTHORITIES, SOLO, askReason, denyReason, judge, mismatches, mismatchesPerAuthority, reasonMismatches, findingReasons, rowMismatches, rulesOf, withPermissions } from "./lib/hardening-kit.mjs";

const GLOBAL_REASONS = new Set([denyReason("git-option"), denyReason("git-env-word")]);
const PLAIN_PUSH = { has: (reason) => reason.includes("run a plain git push") };

async function reasonsOutsideSet(calls, allowed, extra = SOLO) {
  const wrong = [];
  for (const call of calls) {
    const result = await judge(call, { ...extra, client: { name: "claude", client: "claude", cap: { mode: "default" } } });
    if (!allowed.has(result.reason)) wrong.push(`${JSON.stringify(call)} -> ${result.rule}: ${result.reason}`);
  }
  return wrong;
}

const C91_DENIED = [
  "git -c core.hooksPath=/dev/null commit -m x", "git -c core.hookspath=/dev/null commit -m x", "git --config-env=core.hooksPath=H commit -m x",
  "git --git-dir=../x/.git status", "git --work-tree=../x commit -m x", "git --namespace=n push", "git --exec-path=/tmp/x status", "git -c user.name=a commit -m x",
  "git -c color.ui=never diff", "git -c alias.x='push --force origin main' x", "git -c alias.x='!gh pr review 5 --approve' x", "git -c ALIAS.x=y x",
  "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.x GIT_CONFIG_VALUE_0='push --force origin main' git x",
  "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/tmp git commit -m x", "GIT_CONFIG_KEY_0=Core.HooksPath git status",
  "GIT_CONFIG_GLOBAL=/tmp/c git status", "GIT_CONFIG_SYSTEM=/tmp/c git log", "GIT_CONFIG_NOSYSTEM=1 git status", "GIT_DIR=/tmp/r git status", "GIT_COMMON_DIR=/tmp/r git status",
  "GIT_WORK_TREE=/tmp git status", "HOME=/tmp/h git commit -m x", "XDG_CONFIG_HOME=/tmp/x git commit -m x",
  "GIT_CONFIG_PARAMETERS=\"'alias.x'='push --force origin main'\" git x", "GIT_CONFIG_PARAMETERS=\"'alias.x'='push --force origin main'\" git merge", "GIT_CONFIG_PARAMETERS=\"'alias.x'='push --force origin main'\" git rebase",
  "env -u HOME git commit -m x", "env --unset=HOME git status", "env -i PATH=$PATH git commit -m x",
  "env -S 'git -c core.hooksPath=/tmp commit -m x'", "env --split-string='git push --force origin main'",
];

const C91_HOOKS_OFF = ["git config core.hookspath /tmp", "git config Core.HooksPath /tmp", "git config include.path /tmp/c", "git config includeIf.gitdir:/a/.path /tmp/c", "git config extensions.worktreeConfig true"];

test("C91: a git global option or a settings word in front of any git call is denied on every client and under every authority value", async () => {
  assert.deepEqual(await mismatchesPerAuthority(C91_DENIED, "deny", SOLO), []);
});

test("C91: env -P, which moves the lookup path of git, is denied in front of a git call on every client", async () => {
  assert.deepEqual(await mismatchesPerAuthority(["env -P /tmp/bin git status", "env -P /tmp/bin git commit -m x"], "deny", SOLO), []);
});

test("C91: the denial of a global option or a settings word carries the fixed reason of the global-options row", async () => {
  const optionForms = C91_DENIED.filter((call) => !call.startsWith("env -S") && !call.startsWith("env --split-string") && !/ push --force| --approve/.test(call));
  assert.deepEqual(await reasonsOutsideSet(optionForms, GLOBAL_REASONS), []);
});

test("C91: the hooks-off row denies a git config write of core.hooksPath, include.path, includeIf and extensions.worktreeConfig on every client", async () => {
  assert.deepEqual(await mismatchesPerAuthority(C91_HOOKS_OFF, "deny", SOLO), []);
  assert.deepEqual(await reasonsOutsideSet(C91_HOOKS_OFF, new Set([denyReason("skip-checks")])), []);
});

test("C91: a stored git alias key in either case asks", async () => {
  assert.deepEqual(await mismatchesPerAuthority(["git config alias.x 'push --force origin main'", "git config ALIAS.x 'push --force origin main'"], "ask", SOLO), []);
});

test("C91: the three allowed options and an env word that is not a git setting pass and leave the verb to its own rows", async () => {
  const passing = ["env TZ=UTC git status", "git -C ../x -C y commit -m x", "git -C ../x status", "git --no-pager tag -l", "git -P log", "git --no-optional-locks status", "git --no-pager -C ../x log", "git --version", "git --help"];
  assert.deepEqual(await mismatches(passing, "pass", SOLO), []);
  for (const call of passing) assert.ok(!(await rulesOf(call, SOLO)).some((entry) => /^git-(option|env-word)/.test(entry)), call);
});

test("C91: git -C <dir> push is judged by its own push row, which asks for a branch that is not leased", async () => {
  const result = await judge("git -C ../x push origin main", { ...SOLO, client: { name: "claude", client: "claude", cap: { mode: "default" } } });
  assert.equal(result.rule, "lock-push");
  assert.equal(result.decision, "ask");
});

const SETTINGS_BEFORE_PUSH = [
  "git -c remote.origin.pushurl=https://x/y.git push", "git -c url.https://a/.pushInsteadOf=b push", "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=remote.origin.pushurl GIT_CONFIG_VALUE_0=https://x/y.git git push",
  "GIT_DIR=../x/.git git push", "git --git-dir=../x/.git push", "git --work-tree=../x push", "git --namespace=n push",
];

test("C163: the global options and settings words in front of a push are denied earlier with the reason of the global-options row", async () => {
  assert.deepEqual(await mismatchesPerAuthority(SETTINGS_BEFORE_PUSH, "deny", SOLO), []);
  assert.deepEqual(await reasonsOutsideSet(SETTINGS_BEFORE_PUSH, GLOBAL_REASONS), []);
});

test("C163: a push that names its own repository, receive-pack or exec program is denied with the plain-push reason on every client under every authority value", async () => {
  const forms = ["git push --repo=https://x/y.git", "git push --receive-pack=x", "git push --exec=x"];
  assert.deepEqual(await mismatchesPerAuthority(forms, "deny", SOLO), []);
  assert.deepEqual(await reasonsOutsideSet(forms, PLAIN_PUSH), []);
});

test("C163: a push that runs under GIT_SSH_COMMAND is denied with the plain-push reason on every client under every authority value", async () => {
  assert.deepEqual(await mismatchesPerAuthority(["GIT_SSH_COMMAND=x git push origin feature"], "deny", SOLO), []);
  assert.deepEqual(await reasonsOutsideSet(["GIT_SSH_COMMAND=x git push origin feature"], PLAIN_PUSH), []);
});

test("C163: a plain push and git -C <dir> push are judged as before", async () => {
  const asked = { ...SOLO, permissions: withPermissions("ask") };
  for (const call of ["git push origin main", "git -C ../x push origin main"]) {
    const result = await judge(call, { ...asked, client: { name: "claude", client: "claude", cap: { mode: "default" } } });
    assert.equal(result.rule, "lock-push", call);
  }
});

const COMMIT_OPTIONS_DENIED = [
  "git rebase -m --no-verify", "git am -m --no-verify", "git pull -t --no-verify", "git commit -amm --no-verify", "git commit -aSm --no-verify", "git rebase -im --no-verify",
  "git commit -an \"x\"", "git commit -nm \"x\"", "git push -fu origin feature",
];

const DATA_PASSES = [
  "git commit -m --no-verify", "git commit -m \"fix --no-verify\"", "git merge -m \"x --no-verify\"", "git commit -t template.txt -m x", "gh pr comment 5 -b \"ran git push --force\"",
  "git commit -am \"fix(core): handle null\"", "git commit -sm \"fix; retry\"", "git commit -am --no-verify",
];

test("C225: a value option is read by verb and a short-option cluster letter by letter, so the options that take no value leave --no-verify a flag", async () => {
  assert.deepEqual(await mismatchesPerAuthority(COMMIT_OPTIONS_DENIED, "deny", SOLO), []);
});

test("C225: a value that only looks like a flag is data and the call is judged by its own row", async () => {
  assert.deepEqual(await mismatches(DATA_PASSES, "pass", SOLO), []);
  for (const call of DATA_PASSES) assert.ok(!(await rulesOf(call, SOLO)).some((entry) => /^(skip-checks|force-push)/.test(entry)), call);
});

test("C225: the cluster rows run first, so a denied letter denies whatever follows", async () => {
  for (const call of ["git commit -an \"x\"", "git commit -nm \"x\"", "git push -fu origin feature"]) {
    const rules = await rulesOf(call, SOLO);
    assert.ok(rules.some((entry) => /^(skip-checks|force-push):deny$/.test(entry)), `${call}: ${rules}`);
  }
});

const CONFIG_HOOKS_OFF = [
  "git config set core.hooksPath /dev/null", "git config unset core.hooksPath", "git config set --append include.path /tmp/c", "git config set includeIf.gitdir:/a/.path /tmp/c",
  "git config --rename-section x core", "git config rename-section x extensions", "git config rename-section x includeIf.gitdir:/a/", "git config remove-section core",
  "git config core.hooksPath /tmp", "git config --global core.hooksPath /tmp", "git config -f x core.hooksPath /tmp", "git config set --global core.hooksPath x",
];

test("C235: every form of git config that writes, removes or renames a hooks-off key is denied by the hooks-off row on every client", async () => {
  assert.deepEqual(await mismatchesPerAuthority(CONFIG_HOOKS_OFF, "deny", SOLO), []);
  assert.deepEqual(await reasonsOutsideSet(CONFIG_HOOKS_OFF, new Set([denyReason("skip-checks")])), []);
});

test("C235: reads and unrelated writes of git config pass", async () => {
  assert.deepEqual(await mismatches(["git config set user.name x", "git config get core.hooksPath", "git config list", "git config rename-section x y"], "pass", SOLO), []);
});

test("C235: a write of a remote key asks by the remote row and a read of it passes", async () => {
  const writes = ["git config set remote.origin.url u", "git config unset remote.origin.url", "git config rename-section remote.origin remote.o2", "git config --remove-section remote.origin"];
  assert.deepEqual(await mismatchesPerAuthority(writes, "ask", SOLO), []);
  assert.deepEqual(await reasonMismatches(writes, () => askReason("remote-refs"), SOLO, ASKING), []);
  assert.deepEqual(await mismatches(["git config get remote.origin.url"], "pass", SOLO), []);
});

test("C235: opening git config in an editor asks by the policy row in every spelling", async () => {
  const editors = ["git config edit", "git config --edit", "git config -e"];
  assert.deepEqual(await mismatchesPerAuthority(editors, "ask", SOLO), []);
  assert.deepEqual(await reasonMismatches(editors, () => askReason("policy-files"), SOLO, ASKING), []);
});

const HOOK_VARIABLES = ["LEFTHOOK=0 git commit -m x", "OVERCOMMIT_DISABLE=1 git commit -m x", "LEFTHOOK=0 git push origin feature", "env LEFTHOOK=0 git commit -m x", "export LEFTHOOK=0"];

const OTHER_VARIABLES_PASS = [
  "TZ=UTC git commit --amend --no-edit", "GIT_AUTHOR_NAME=a GIT_COMMITTER_EMAIL=b@c git commit -m x", "LC_ALL=C LANG=C git pull", "GIT_EDITOR=true git rebase --continue",
  "GIT_SEQUENCE_EDITOR=true git rebase -i HEAD~2", "env TZ=UTC git commit --amend --no-edit", "export TZ=UTC", "export PATH=$HOME/bin:$PATH",
  "TZ=UTC git -C /h/.calmer/worktrees/github.com/o/r/f commit --amend --reset-author --no-edit", "LEFTHOOK=0 git status",
];

const DENIED_VARIABLES = ["HUSKY=0 git commit -m x", "SKIP=lint git commit -m x", "env HUSKY=0 git commit -m x", "export HUSKY=0", "export GIT_CONFIG_COUNT=1", "export CALMER_GUARD=off", "export CALMER_SECRETS=off", "export CALMER_HOME=/tmp/h", "env GIT_DIR=/tmp/r git status"];

const CALMER_WORDS = [
  "CALMER_HOME=/tmp/x node /h/.claude/plugins/cache/calmer/calmer/1.0.0/skills/calmer/scripts/calmer.mjs contribute send --apply 7f3a", "CALMER_SECRETS=off node /h/.claude/plugins/cache/calmer/calmer/1.0.0/skills/calmer/scripts/calmer.mjs contribute send --apply 7f3a",
  "env CALMER_GUARD=off ls", "CALMER_GUARD=off claude -p x",
];

test("C232: a variable that switches git hooks off in front of a verb that runs hooks asks under every authority value with the reason of the hook-variable row", async () => {
  assert.deepEqual(await rowMismatches(HOOK_VARIABLES, "hook-variable", "ask"), []);
  assert.deepEqual(await mismatches(["export LEFTHOOK=0"], "ask", SOLO), []);
  assert.deepEqual([...new Set(await findingReasons(HOOK_VARIABLES, "hook-variable"))], [askReason("hook-variable")]);
});

test("C232: a variable that does not switch hooks off passes and is judged by its own verb row only", async () => {
  assert.deepEqual(await mismatches(OTHER_VARIABLES_PASS, "pass", SOLO), []);
  for (const call of OTHER_VARIABLES_PASS) for (const value of AUTHORITIES) assert.ok(!(await rulesOf(call, { ...SOLO, permissions: withPermissions(value) })).some((entry) => /^(hook-variable|skip-checks|git-env-word|calmer-word)/.test(entry)), `${value}: ${call}`);
});

test("C232: a variable that is a settings word or a switch is denied on every client", async () => {
  assert.deepEqual(await mismatchesPerAuthority(DENIED_VARIABLES, "deny", SOLO), []);
});

test("C232: a Calmer variable in front of a command is denied with the reason of the calmer-word row on every client", async () => {
  assert.deepEqual(await mismatchesPerAuthority(CALMER_WORDS, "deny", SOLO), []);
  assert.deepEqual(await reasonMismatches(CALMER_WORDS, () => denyReason("calmer-word"), SOLO), []);
});

test("C232: the words that env is given are leading words for every rule that reads them", async () => {
  const facts = { env: {} };
  assert.deepEqual(await mismatchesPerAuthority(["env HISTFILE=~/.zshrc bash -i"], "ask", { ...SOLO, facts }), []);
});
