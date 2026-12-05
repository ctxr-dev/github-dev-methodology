import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { TERMINAL_LINE } from "../../plugins/calmer/skills/calmer/scripts/core/authority/reasons.mjs";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-deny-git.mjs";
import { assertFrame, assertHits, assertMisses, hitBy, judge } from "./rows-judge.mjs";

const bypass = JSON.parse(readFileSync(new URL("../fixtures/live/git/git-hook-bypass.json", import.meta.url), "utf8"));

test("force-push: every form of a force is denied and the dry run passes", () => {
  assertHits(rows, "force-push", "deny", [
    "git push --force origin main",
    "git push -f",
    "git push -fu origin feature",
    "git push --force-with-lease",
    "git push --force-with-lease=main",
    "git push --force-if-includes origin main",
    "git push --force-w origin main",
    "git push origin +main",
    "git push origin +HEAD:main",
    "git push origin feature --force",
    "./g push --force origin main",
    "git -C ../x push -f",
    "sh -c 'git push --force'",
  ]);
  assertMisses(rows, "force-push", ["git push --dry-run", "git push -n", "git push origin feature", "git push -u origin feature", "git push --follow-tags", "git fetch origin +refs/heads/x:refs/remotes/origin/x", "git commit -f x", "git push --no-force-with-lease origin x"]);
});

test("skip-checks: each way to skip a hook is denied", () => {
  assertHits(rows, "skip-checks", "deny", [
    "git commit --no-verify -m x",
    "git commit --no-veri -m x",
    "git commit --no-ver -m x",
    "git commit --no -m x",
    "git merge --no-veri x",
    "git push --no-v",
    "git rebase --no-ver main",
    "git pull --no-v origin main",
    "git commit -an",
    "git commit -nm x",
    "git am -n p.mbox",
    "git am --no-v p.mbox",
    "git merge --no-verify x",
    "git push --no-verify",
    "git rebase --no-verify main",
    "git pull --no-verify",
    "git config core.hooksPath /tmp",
    "git config set --global core.hooksPath x",
    "git config --unset core.hooksPath",
    "git config extensions.worktreeConfig true",
    "git config include.path x",
    "git config includeIf.gitdir:/x/.path y",
    "git config --rename-section x core",
    "git config --remove-section includeIf.gitdir:/x/",
    "HUSKY=0 git commit -m x",
    "SKIP=lint git commit -m x",
    "env HUSKY=0 git commit -m x",
    "HUSKY=0 env git commit -m x",
    "HUSKY=0 ./g commit -m x",
    "export HUSKY=0",
    "export SKIP=pre-commit",
    "declare -x HUSKY=0",
  ]);
});

test("skip-checks: near misses pass", () => {
  assertMisses(rows, "skip-checks", [
    "git push -n",
    "git merge -n",
    "git rebase -n",
    "git pull -n",
    "git commit -m 'skip --no-verify'",
    "git commit -mnote",
    "git config core.hooksPath",
    "git config --get core.hooksPath",
    "git config user.name x",
    "HUSKY=0 npm test",
    "SKIP=1 make build",
    "export TZ=UTC",
    "export PATH=$HOME/bin:$PATH",
  ]);
});

test("skip-checks: agrees with every recorded abbreviation of git-hook-bypass.json, and denies the ones that git rejects as ambiguous", () => {
  let checked = 0;
  let rejected = 0;
  for (const [verb, results] of Object.entries(bypass.results)) {
    for (const result of results) {
      if (result.option === "(none)") continue;
      const skips = result.operationSucceeded === true && result.hooksFired.length === 0;
      const ambiguous = result.rc === 129 && /ambiguous option/.test(result.firstError);
      const matched = hitBy(rows, "skip-checks", result.command) !== null;
      assert.equal(matched, skips || ambiguous, `${verb}: ${result.command}`);
      checked += 1;
      if (ambiguous) rejected += 1;
    }
  }
  assert.ok(checked >= 25, `only ${checked} recorded results were checked`);
  assert.ok(rejected >= 10, `only ${rejected} recorded ambiguous abbreviations were checked`);
});

test("empty-commit: --allow-empty is denied and --allow-empty-message is not matched", () => {
  assertHits(rows, "empty-commit", "deny", ["git commit --allow-empty -m x", "git commit --allow-empty", "git commit -m x --allow-empty", "git -C ../x commit --allow-empty -m y"]);
  assertMisses(rows, "empty-commit", ["git commit --allow-empty-message -m ''", "git commit -m x", "git cherry-pick --allow-empty abc"]);
});

test("git-option: only -C, --no-pager and --no-optional-locks may stand before the verb", () => {
  assertHits(rows, "git-option", "deny", [
    "git -c core.hooksPath=/dev/null commit -m x",
    "git --git-dir=../x/.git status",
    "git --work-tree=../x commit -m x",
    "git -c color.ui=never diff",
    "git --namespace=x status",
    "git --exec-path=/x status",
    "git --config-env=a=B status",
    "git -C ../x -c a=b status",
    "git -c alias.st=status st",
    "git -c alias.x='!sh' x",
    "git -p log",
    "/tmp/g -c core.hooksPath=/dev/null commit -m x",
  ]);
  assertMisses(rows, "git-option", ["git -C ../x status", "git --no-pager tag -l", "git -P log", "git --version", "git --help", "git --no-optional-locks status", "git status --short", "make -f Makefile push", "tar -c -f a.tgz b", "docker -c ctx ps"]);
});

test("git-env-word: a word or env option that changes what git sees is denied", () => {
  assertHits(rows, "git-env-word", "deny", [
    "HOME=/tmp/h git commit -m x",
    "env -u HOME git status",
    "GIT_CONFIG_NOSYSTEM=1 git status",
    "GIT_CONFIG_KEY_0=Core.HooksPath GIT_CONFIG_COUNT=1 git commit -m x",
    "GIT_CONFIG_PARAMETERS=x git status",
    "GIT_CONFIG_VALUE_3=x git status",
    "GIT_CONFIG_GLOBAL=/x git status",
    "GIT_CONFIG_SYSTEM=/x git status",
    "GIT_DIR=x git status",
    "GIT_COMMON_DIR=x git status",
    "GIT_WORK_TREE=x git status",
    "XDG_CONFIG_HOME=/x git status",
    "env HOME=/x git status",
    "HOME=/tmp/h env git status",
    "env -i TZ=UTC git status",
    "env -u HOME nice git status",
    "HOME=/x ./g commit -m x",
    "export GIT_CONFIG_COUNT=1",
    "export HOME=/tmp/x",
    "declare -x GIT_DIR=x",
  ]);
  assertMisses(rows, "git-env-word", ["env TZ=UTC git status", "TZ=UTC git status", 'env -S "git status"', "HOME=/tmp/h ls", "export TZ=UTC", "export PATH=$HOME/bin:$PATH", "git_dir=x git status", "GIT_CONFIG_KEY=x git status", "env -u HOME ls", "git status"]);
});

test("wrapped calls are judged where the git command stands", () => {
  assert.ok(hitBy(rows, "force-push", "bash -c 'git add . && git push -f'") !== null);
  assert.ok(hitBy(rows, "skip-checks", "env FOO=1 sudo git commit --no-verify -m x") !== null);
  assert.equal(judge(rows, "node -e 'require(\"child_process\").execSync(\"git push --force\")'").length, 0);
});

test("a call that holds two denied forms reports both rows", () => {
  const rules = judge(rows, "HUSKY=0 git commit --allow-empty --no-verify -m x").map((hit) => hit.rule);
  assert.deepEqual([...new Set(rules)].sort(), ["empty-commit", "skip-checks"]);
});

test("the deny reasons are a rule id and fixed wording, end with the terminal line and echo nothing of the call", () => {
  const marker = "markerbranch7f3a";
  const calls = [
    ["force-push", `git push --force origin ${marker}`],
    ["skip-checks", `git commit --no-verify -m ${marker}`],
    ["empty-commit", `git commit --allow-empty -m ${marker}`],
    ["git-option", `git -c ${marker}=x status`],
    ["git-env-word", `HOME=/tmp/${marker} git status`],
  ];
  for (const [rule, text] of calls) assertFrame(hitBy(rows, rule, text), TERMINAL_LINE, [marker, text]);
});

test("every row id is unique and every row has a match function", () => {
  const ids = rows.map((row) => row.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const row of rows) assert.equal(typeof row.match, "function");
});
