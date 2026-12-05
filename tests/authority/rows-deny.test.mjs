import assert from "node:assert/strict";
import { test } from "node:test";
import { TERMINAL_LINE } from "../../plugins/calmer/skills/calmer/scripts/core/authority/reasons.mjs";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-deny.mjs";
import { assertFrame, hitBy, judge, rulesOf } from "./rows-judge.mjs";

const EXPECTED_IDS = ["force-push", "skip-checks", "empty-commit", "git-option", "git-env-word", "plain-push", "review-approve", "comment-edit", "barrier", "api-unreadable", "always-deny", "calmer-word", "secrets-allow", "deny-canary"];

const ONE_PER_ROW = {
  "force-push": "git push --force origin feature",
  "skip-checks": "git commit --no-verify -m x",
  "empty-commit": "git commit --allow-empty -m x",
  "git-option": "git -c core.hooksPath=/dev/null commit -m x",
  "git-env-word": "HOME=/tmp/h git commit -m x",
  "plain-push": "git push --repo=https://example.test/x.git",
  "review-approve": "gh pr review 5 --approve",
  "comment-edit": "gh pr comment 5 --edit-last",
  barrier: "gh api -X DELETE repos/o/r/rulesets/7",
  "api-unreadable": "gh api graphql -F query=@f",
  "calmer-word": "env CALMER_GUARD=off ls",
  "secrets-allow": "calmer secrets allow 7f3a",
  "deny-canary": "calmer probe",
};

const SCOPED = { config: { permissions: { commit: "scoped", push: "scoped", pr: "scoped", merge: "scoped", auto_merge: "scoped" } }, client: "claude" };

test("the always-deny rows are the twelve rows of the always-deny spec, the plain-push row of the tokenizer spec and the fallback row for the guard data, with unique ids", () => {
  assert.deepEqual(rows.map((row) => row.id), EXPECTED_IDS);
  for (const row of rows) assert.equal(typeof row.match, "function");
});

test("each row has a positive that it alone is named for, with a framed reason", () => {
  for (const [rule, text] of Object.entries(ONE_PER_ROW)) {
    const hit = hitBy(rows, rule, text);
    assert.ok(hit !== null, `${rule}: ${text}`);
    assert.equal(hit.decision, "deny");
    assertFrame(hit, TERMINAL_LINE);
  }
});

test("every hit of an always-deny row is a deny, never an ask or an allow", () => {
  for (const text of Object.values(ONE_PER_ROW)) for (const hit of judge(rows, text)) assert.equal(hit.decision, "deny", text);
});

test("the strictest row wins over a scoped commit: the rows read no setting", () => {
  assert.ok(hitBy(rows, "skip-checks", "git commit --no-verify -m x", SCOPED) !== null);
  assert.deepEqual(rulesOf(rows, "git commit --no-verify -m x", SCOPED), rulesOf(rows, "git commit --no-verify -m x", {}));
});

test("a repo that is not set up and an unresolved repo are still guarded", () => {
  for (const context of [{}, { config: null, repo: null }, { cwd: "/nowhere" }]) {
    for (const text of ["git push --force origin feature", "gh pr review 5 --approve", "git commit --no-verify -m x", "git commit --allow-empty -m x"]) {
      assert.ok(judge(rows, text, context).some((hit) => hit.decision === "deny"), text);
    }
  }
});

test("plain tokens and the ordinary forms pass", () => {
  for (const text of ["echo hi", "./make test", "ls && git status", "git push origin feature", "git commit -m 'fix: x'", "gh pr view 5", "gh pr comment 5 -b hi", "gh pr review 5 --comment -b x", "git status", "git push --dry-run", "calmer secrets scan", "calmer config guard on"]) {
    assert.deepEqual(judge(rows, text), [], text);
  }
});

test("interpreter text is never read by an always-deny row", () => {
  assert.deepEqual(judge(rows, "node -e 'require(\"child_process\").execSync(\"git push --force\")'"), []);
  assert.deepEqual(judge(rows, "python3 -c 'import os; os.system(\"git commit --no-verify\")'"), []);
});

test("a heredoc that a shell reads is judged and a heredoc that stays data is not", () => {
  assert.ok(rulesOf(rows, "bash <<'EOF'\ngit push --force origin feature\nEOF").includes("force-push"));
  assert.deepEqual(rulesOf(rows, "cat <<'EOF'\ngit push --force origin feature\nEOF"), []);
});
