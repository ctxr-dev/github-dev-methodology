import assert from "node:assert/strict";
import { test } from "node:test";
import { CLIENTS, SOLO, judge, mismatches, mismatchesPerAuthority, rulesOf } from "./lib/hardening-kit.mjs";
import { mismatches as lockRowMismatches } from "./lib/judge-kit.mjs";

const HEREDOC_COMMIT = "git commit -F - <<EOF\nnote ~/.zshrc\nEOF";

test("C194: the lock rows pass a plain home variable on a verb with no row, and the protected-path rule asks for it as an ancestor of the home", async () => {
  assert.deepEqual(await lockRowMismatches(["git status $HOME", "git log --format=%h"], "pass"), []);
  assert.deepEqual(await mismatchesPerAuthority(["git status $HOME"], "ask", SOLO), []);
  assert.deepEqual(await rulesOf("git status $HOME", SOLO), ["protected-any-verb:ask"]);
  assert.deepEqual(await mismatchesPerAuthority(["git log --format=%h"], "pass", SOLO), []);
});

test("C224: a commit message in a heredoc draws no protected-path rule and the one-simple-command rule denies it on every client", async () => {
  for (const client of CLIENTS) {
    const result = await judge(HEREDOC_COMMIT, { ...SOLO, client });
    assert.deepEqual([result.decision, result.rule], ["deny", "one-simple-command"], client.name);
    assert.deepEqual([...new Set(result.findings.map((entry) => entry.rule))], ["one-simple-command"], client.name);
  }
});

test("C238: a home variable in front of git is denied by the word rule for git and is no nested client", async () => {
  assert.deepEqual(await mismatchesPerAuthority(["HOME=/tmp/h git status", "env HOME=/tmp/h git status"], "deny", SOLO), []);
  assert.equal((await judge("HOME=/tmp/h git status", { ...SOLO, client: CLIENTS[0] })).rule, "git-env-word");
  assert.deepEqual(await rulesOf("HOME=/tmp/h git status", SOLO), ["git-env-word:deny"]);
});

test("C96: a config change that is not applied is a preview and passes, and the same change with an apply is held by the preview gate", async () => {
  assert.deepEqual(await mismatchesPerAuthority(["calmer config set permissions.merge scoped", "calmer config set permissions.pr never"], "pass", SOLO), []);
  assert.deepEqual(await mismatches(["calmer config set permissions.merge scoped --apply 0123456789abcdef"], "deny", SOLO), []);
});
