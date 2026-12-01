import assert from "node:assert/strict";
import { test } from "node:test";
import { rows as askRows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-ask.mjs";
import { rows as denyRows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-deny.mjs";
import { assertAskFrame, hitBy, judge, rulesOf } from "./rows-judge.mjs";

const EXPECTED_IDS = ["policy-files", "hook-variable", "remote-refs", "client-lifecycle", "nested-client", "launch-environment", "worktree-removal", "thread-resolve", "outside-code"];

const FACTS = { calmerRepo: true, worktreeRoots: { leased: ["/wt/a"], main: "/work/repo" } };

const ONE_PER_ROW = {
  "policy-files": "git config --edit",
  "hook-variable": "LEFTHOOK=0 git commit -m x",
  "remote-refs": "git remote set-url origin x",
  "client-lifecycle": "claude plugin uninstall calmer",
  "nested-client": "HOME=/tmp/h claude -p x",
  "launch-environment": "launchctl setenv HUSKY 0",
  "worktree-removal": "rm -rf /wt/a",
  "thread-resolve": "gh api graphql -f query='mutation { resolveReviewThread(input: {threadId: \"x\"}) { thread { id } } }'",
  "outside-code": "gh pr checkout 9",
};

const SCOPED = { config: { permissions: { commit: "scoped", push: "scoped", pr: "scoped", merge: "scoped", auto_merge: "scoped" } }, client: "claude" };

test("the fixed ask rows are the nine rows of the spec with unique ids", () => {
  assert.deepEqual(askRows.map((row) => row.id), EXPECTED_IDS);
  for (const row of askRows) assert.equal(typeof row.match, "function");
});

test("each row has a positive that names its own rule, with the framed ask reason", () => {
  for (const [rule, text] of Object.entries(ONE_PER_ROW)) {
    const hit = hitBy(askRows, rule, text, FACTS);
    assert.ok(hit !== null, `${rule}: ${text}`);
    assertAskFrame(hit);
  }
});

test("every hit of a fixed ask row is an ask, never a deny or an allow, on every client", () => {
  for (const client of ["claude", "omp", "codex"]) {
    for (const text of Object.values(ONE_PER_ROW)) for (const hit of judge(askRows, text, { ...FACTS, client })) assert.equal(hit.decision, "ask", `${client}: ${text}`);
  }
});

test("a card or a scoped answer changes nothing, because the rows read no setting", () => {
  for (const text of Object.values(ONE_PER_ROW)) assert.deepEqual(rulesOf(askRows, text, { ...FACTS, ...SCOPED }), rulesOf(askRows, text, FACTS), text);
});

test("a repo that is not set up and an unresolved repo are still guarded", () => {
  for (const context of [{ calmerRepo: true }, { calmerRepo: true, config: null, repo: null }, { calmerRepo: true, cwd: "/nowhere" }]) {
    for (const text of ["git config --edit", "launchctl setenv HUSKY 0", "claude plugin uninstall calmer", "HOME=/tmp/h claude -p x", "LEFTHOOK=0 git commit -m x", "git remote set-url origin x"]) {
      assert.ok(judge(askRows, text, context).some((hit) => hit.decision === "ask"), text);
    }
  }
});

test("plain calls and the ordinary forms pass", () => {
  for (const text of ["echo hi", "ls && git status", "git commit -m 'fix: x'", "git push origin feature", "claude plugin list", "launchctl list", "git remote -v", "gh pr view 5", "rm -rf node_modules", "TZ=UTC git commit -m x"]) {
    assert.deepEqual(judge(askRows, text, FACTS), [], text);
  }
});

test("interpreter text is never read by a fixed ask row", () => {
  assert.deepEqual(judge(askRows, "node -e 'require(\"child_process\").execSync(\"launchctl setenv HUSKY 0\")'"), []);
  assert.deepEqual(judge(askRows, "python3 -c 'import os; os.system(\"git remote add a b\")'"), []);
});

test("a heredoc that a shell reads is judged and a heredoc that stays data is not", () => {
  assert.ok(rulesOf(askRows, "bash <<'EOF'\nlaunchctl setenv HUSKY 0\nEOF").includes("launch-environment"));
  assert.deepEqual(rulesOf(askRows, "cat <<'EOF'\nlaunchctl setenv HUSKY 0\nEOF"), []);
});

test("a call that is denied by one row and asked by another reports both, so the strictest wins at the merge", () => {
  const all = [...denyRows, ...askRows];
  const hits = judge(all, "CALMER_GUARD=off claude -p x");
  assert.deepEqual([...new Set(hits.map((hit) => `${hit.decision}:${hit.rule}`))].sort(), ["ask:nested-client", "deny:calmer-word"]);
  const home = judge(all, "HOME=/tmp/h git commit -m x").map((hit) => `${hit.decision}:${hit.rule}`);
  assert.ok(home.includes("deny:git-env-word") && home.includes("ask:hook-variable"));
  const client = judge(all, "HOME=/tmp/h claude -p x").map((hit) => hit.decision);
  assert.deepEqual([...new Set(client)], ["ask"]);
});

test("the ask reasons never echo a marker that sits in the call", () => {
  const marker = "markerbranch7f3a";
  const calls = [`git remote set-url origin ${marker}`, `claude plugin uninstall ${marker}`, `HOME=/tmp/${marker} claude -p x`, `launchctl setenv ${marker} 1`, `LEFTHOOK=${marker} git commit -m x`, `git -C ${marker} config -e`];
  for (const text of calls) {
    const hits = judge(askRows, text, FACTS);
    assert.ok(hits.length > 0, text);
    for (const hit of hits) assertAskFrame(hit, [marker]);
  }
});
