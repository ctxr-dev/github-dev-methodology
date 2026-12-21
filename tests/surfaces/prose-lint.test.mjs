import assert from "node:assert/strict";
import { test } from "node:test";
import { codeLines } from "../../plugins/calmer/skills/calmer/scripts/core/prose-claims/code-lines.mjs";
import { commitProblems, harnessProblems, rawReadProblems, textProblems } from "../../plugins/calmer/skills/calmer/scripts/core/prose-claims/lint.mjs";

const fenced = (...lines) => ["```sh", ...lines, "```"].join("\n");

test("code lines are the fenced lines and the inline spans, with a continued line joined", () => {
  const text = ["Run `calmer status` now.", fenced("git commit \\", "  -m 'x'"), "plain words"].join("\n");
  assert.deepEqual(codeLines(text), ["calmer status", "git commit    -m 'x'"]);
});

test("a client-only tool name or the xd scheme in the text fails and is named", () => {
  for (const word of ["xd://", "AskUserQuestion", "ExitPlanMode", "EnterPlanMode", "TodoWrite", "SendMessage", "request_user_input", "apply_patch", "update_plan"]) {
    assert.deepEqual(harnessProblems(`Ask with ${word} first.`), [`names the client-only tool ${word}`], word);
  }
  assert.deepEqual(harnessProblems("Ask with the question tool of the client."), []);
});

test("a raw read of review threads, reviews, comments or a failing log fails", () => {
  const raw = [
    "gh pr view 5 --comments",
    "gh pr view 5 --json comments",
    "gh pr view 5 --json title,reviews",
    "gh pr view 5 --json=reviews,comments",
    "gh api repos/o/r/pulls/5/comments",
    "gh api repos/o/r/pulls/5/reviews",
    "gh api repos/o/r/issues/5/comments?per_page=100",
    "gh api graphql -f query='{ node { reviewThreads { nodes { id } } } }'",
    "gh run view 123 --log",
    "gh run view 123 --log-failed",
    "gh pr view 5 --json latestReviews",
    "gh pr view 5 --json title,latestReviews",
    "gh api repos/o/r/actions/jobs/1/logs",
    "gh api repos/o/r/actions/runs/1/logs",
    "gh api repos/o/r/actions/runs/1/attempts/2/logs",
    "gh api repos/o/r/pulls/comments/123",
    "gh api repos/o/r/issues/comments/123",
    "gh api repos/o/r/pulls/5/reviews/9",
  ];
  for (const command of raw) assert.equal(rawReadProblems(`Read it with \`${command}\`.`).length, 1, command);
});

test("the safe reads pass", () => {
  const safe = [
    "calmer pr read 5 --threads",
    "calmer pr read 5 --log",
    "gh pr view 5 --json title,state",
    "gh api repos/o/r/pulls/5/commits",
    "gh run list --limit 3",
    "gh api repos/o/r/actions/runs/1",
    "gh api repos/o/r/actions/runs/1/jobs",
    "gh api repos/o/r/comments/123/reactions",
  ];
  for (const command of safe) assert.deepEqual(rawReadProblems(`Use \`${command}\`.`), [], command);
});

test("a raw read in plain words and in a fenced block is found as well", () => {
  assert.equal(rawReadProblems("Use gh pr view 5 --comments to read them.").length, 1);
  assert.equal(rawReadProblems(fenced("gh run view 9 --log-failed")).length, 1);
});

test("a commit message goes in -m or -F and never in a heredoc or a live substitution", () => {
  const good = [
    "git commit -m 'fix the login'",
    "git commit -F message.txt",
    "git commit --file message.txt",
    'git commit -m "fix the login"',
    "git commit --amend --no-edit",
    "git commit -C HEAD",
    "git -C wt commit -m 'x'",
    "git -C wt commit -F message.txt",
    "git -c user.name=x commit -m 'x'",
    "git --no-pager commit -m 'x'",
    "git -C wt -c user.name=x --no-pager commit -m 'x'",
    "git -C \"my dir\" commit -m 'x'",
    "git commit -m 'x' && git push",
  ];
  for (const command of good) assert.deepEqual(commitProblems(`Run \`${command}\`.`), [], command);
  const bad = [
    "git commit",
    "git commit -m \"$(cat <<'EOF'\nline\nEOF\n)\"",
    "git commit -F - <<EOF",
    "git commit -m \"fix `x`\"",
    'git commit -m "fix ${X}"',
    "git commit --amend",
    "git -C wt commit",
    "git -C wt commit --amend",
    "git -c user.name=x commit",
    "git --no-pager commit",
    "git -C wt -c user.name=x --no-pager commit",
    "git -C wt -c user.name=x commit -F - <<EOF",
    "git -C \"my dir\" commit",
    "git commit && git tag -m 'release'",
    "git commit; git tag -m 'release'",
  ];
  for (const command of bad) assert.equal(commitProblems(fenced(command)).length, 1, command);
});

test("the words git commit in plain prose outside code are not a command", () => {
  assert.deepEqual(commitProblems("Never push an empty git commit to restart checks."), []);
});

test("the text lint joins the three rules and names the line of each problem", () => {
  const found = textProblems(["fine line", "Ask with AskUserQuestion.", "Use `gh pr view 5 --comments`.", fenced("git commit")].join("\n"));
  assert.equal(found.length, 3);
  assert.match(found[0], /AskUserQuestion/);
  assert.match(found[1], /raw read/);
  assert.match(found[2], /commit/);
});

test("the short comment flag of gh pr view is a raw read in every place and combination", () => {
  for (const command of ["gh pr view 5 -c", "gh pr view -c 5", "gh pr view 5 -R o/r -c", "gh pr view 5 -wc", "gh pr view 5 -cw"]) {
    assert.equal(rawReadProblems(`Read it with \`${command}\`.`).length, 1, command);
  }
  assert.equal(rawReadProblems("Use gh pr view 5 -c to read them.").length, 1);
  assert.equal(rawReadProblems(fenced("gh pr view 5 -c")).length, 1);
});

test("the other short flags of gh pr view stay safe reads", () => {
  for (const command of ["gh pr view 5 -R o/r", "gh pr view 5 -w", "gh pr view 5 -R o/cc --json title", "gh pr view 5 --repo o/r -q .title"]) {
    assert.deepEqual(rawReadProblems(`Use \`${command}\`.`), [], command);
  }
});
