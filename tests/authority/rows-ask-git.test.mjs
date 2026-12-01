import assert from "node:assert/strict";
import { test } from "node:test";
import { shippedGuardData } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-shipped.mjs";
import { remoteRefNearMisses } from "../../plugins/calmer/skills/calmer/scripts/core/authority/remote-refs.mjs";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-ask-git.mjs";
import { assertAskFrame, assertHits, assertMisses, hitBy, judge } from "./rows-judge.mjs";

test("policy-files: every form of git config edit asks, because the editor can write any key", () => {
  assertHits(rows, "policy-files", "ask", [
    "git config edit",
    "git config --edit",
    "git config -e",
    "git config --global -e",
    "git config --global edit",
    "git config -f x --edit",
    "git -C ../x config -e",
    "./g config -e",
    "sh -c 'git config --edit'",
  ]);
  assertMisses(rows, "policy-files", ["git config --get core.editor", "git config core.editor vim", "git config --list", "git config list", "git commit -e", "git tag -e x", "git config --global user.name x", "echo git config --edit"]);
});

test("hook-variable: a variable that is not allow-listed in front of a hook verb asks", () => {
  assertHits(rows, "hook-variable", "ask", [
    "LEFTHOOK=0 git commit -m x",
    "OVERCOMMIT_DISABLE=1 git commit -m x",
    "LEFTHOOK=0 git push",
    "FOO=1 git merge x",
    "FOO=1 git rebase trunk",
    "FOO=1 git pull",
    "FOO=1 git am p.mbox",
    "env LEFTHOOK=0 git commit -m x",
    "LEFTHOOK=0 env git commit -m x",
    "LEFTHOOK=0 ./g commit -m x",
    "GIT_AUTHOR_NAME=x LEFTHOOK=0 git commit -m x",
    "LEFTHOOK=0 git -C ../x commit -m x",
    "sh -c 'LEFTHOOK=0 git commit -m x'",
    "export LEFTHOOK=0",
    "export OVERCOMMIT_DISABLE=1",
    "declare -x LEFTHOOK=0",
    "typeset -x OVERCOMMIT_DISABLE=1",
  ]);
});

test("hook-variable: allow-listed names, verbs that run no hook and the names of the hooks-off row pass", () => {
  assertMisses(rows, "hook-variable", [
    "TZ=UTC git commit --amend --no-edit",
    "LEFTHOOK=0 git status",
    "LEFTHOOK=0 git log",
    "LEFTHOOK=0 git diff",
    "GIT_AUTHOR_NAME=x GIT_COMMITTER_DATE=y git commit -m x",
    "LC_ALL=C git commit -m x",
    "LANG=C git push",
    "GIT_EDITOR=true git rebase -i trunk",
    "GIT_SEQUENCE_EDITOR=: git rebase -i trunk",
    "HUSKY=0 git commit -m x",
    "SKIP=lint git commit -m x",
    "export HUSKY=0",
    "export TZ=UTC",
    "export PATH=$HOME/bin:$PATH",
    "LEFTHOOK=0 make test",
    "LEFTHOOK=0 npm test",
    "git commit -m x",
  ]);
});

test("hook-variable: the allow-list is the data of hook-env-allow.json, so each positive passes and each near miss asks", () => {
  const { hookEnvAllow } = shippedGuardData();
  assert.ok(hookEnvAllow.positives.length >= 9 && hookEnvAllow.nearMisses.length >= 12);
  for (const verb of hookEnvAllow.verbs) {
    for (const name of hookEnvAllow.positives) assert.equal(hitBy(rows, "hook-variable", `${name}=x git ${verb}`), null, `${name} ${verb}`);
    for (const name of hookEnvAllow.nearMisses) assert.ok(hitBy(rows, "hook-variable", `${name}=x git ${verb}`) !== null, `${name} ${verb}`);
  }
});

test("remote-refs: every form that changes what Calmer takes a remote to have asks", () => {
  assertHits(rows, "remote-refs", "ask", [
    "git update-ref refs/remotes/origin/trunk 0123abc",
    "git update-ref -d refs/remotes/origin/trunk",
    "git remote set-url origin x",
    "git remote add up https://example.test/r.git",
    "git remote rename origin up",
    "git remote remove up",
    "git fetch . refs/heads/a:refs/remotes/origin/b",
    "git fetch origin +refs/heads/a:refs/remotes/origin/b",
    "git pull . refs/heads/a:refs/remotes/origin/b",
    "git push origin x:refs/remotes/origin/y",
    "git config remote.origin.url x",
    "git config --add remote.origin.fetch x",
    "git config --unset remote.origin.url",
    "git config set remote.origin.url x",
    "git config unset remote.origin.url",
    "git config --rename-section remote.origin remote.up",
    "git config rename-section remote.origin remote.up",
    "git -C ../x remote add a b",
    "./g remote add a b",
    "sh -c 'git remote set-url origin x'",
  ]);
});

test("remote-refs: the listed near misses pass", () => {
  assertMisses(rows, "remote-refs", [
    "git remote -v",
    "git remote show origin",
    "git remote",
    "git fetch",
    "git pull",
    "git fetch origin trunk",
    "git push origin feature",
    "git update-ref refs/heads/b 0123abc",
    "git config --get remote.origin.url",
    "git config get remote.origin.url",
    "git config user.name x",
    "echo git remote add a b",
  ]);
});

test("remote-refs: a route that no form lists is a stated limit and no form is added", () => {
  assertMisses(rows, "remote-refs", ["git remote rm up", "git remote prune origin", "git remote update", "git remote set-head origin -a", "git remote set-branches origin x"]);
});

test("remote-refs: the rows and remote-refs.json agree, so every positive asks and every near miss passes", () => {
  const data = shippedGuardData().remoteRefs;
  let positives = 0;
  for (const form of data.forms) {
    for (const words of form.positives) {
      assert.ok(hitBy(rows, "remote-refs", words.join(" ")) !== null, `${form.id}: ${words.join(" ")}`);
      positives += 1;
    }
  }
  const nearMisses = remoteRefNearMisses(data);
  for (const words of nearMisses) assert.equal(hitBy(rows, "remote-refs", words.join(" ")), null, words.join(" "));
  assert.ok(positives >= 15 && nearMisses.length >= 10, `${positives} positives, ${nearMisses.length} near misses`);
});

test("the ask reasons are the rule id and the slot sentence and hold nothing of the call", () => {
  const marker = "markerbranch7f3a";
  assertAskFrame(hitBy(rows, "policy-files", `git -C ${marker} config -e`), [marker]);
  assertAskFrame(hitBy(rows, "hook-variable", `LEFTHOOK=${marker} git commit -m x`), [marker, "LEFTHOOK=0"]);
  assertAskFrame(hitBy(rows, "remote-refs", `git remote set-url origin ${marker}`), [marker]);
  assert.equal(hitBy(rows, "remote-refs", "git remote set-url origin x").reason, "remote-refs: Change which commits Calmer treats as already on the remote? The secret check before a push would skip them. Continue?");
});

test("no row of this module denies, every row id is unique and a plain call passes", () => {
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
  for (const text of ["git config -e", "LEFTHOOK=0 git commit -m x", "git remote add a b"]) for (const hit of judge(rows, text)) assert.equal(hit.decision, "ask");
  assert.deepEqual(judge(rows, "git status && git log --oneline"), []);
});
