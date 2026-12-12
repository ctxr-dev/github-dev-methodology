import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { amendCommand, checkCommits, judgeCommits } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/commit-checks.mjs";
import { DISCLOSURE, NOREPLY, OFFSET_DATE, contribution, execFor, git, sandbox } from "./lib/checks-world.mjs";

const offset = { GIT_AUTHOR_DATE: OFFSET_DATE, GIT_COMMITTER_DATE: OFFSET_DATE };
const failuresOf = (result) => result.commits.map((commit) => commit.failures);

function signedCommit(c) {
  const tree = git(c.worktree, ["rev-parse", "HEAD^{tree}"]);
  const parent = git(c.worktree, ["rev-parse", "HEAD"]);
  const stamp = `${NOREPLY} <${NOREPLY}> 1796119200 +0000`;
  const body = `tree ${tree}\nparent ${parent}\nauthor ${stamp}\ncommitter ${stamp}\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n abcdef\n -----END PGP SIGNATURE-----\n\nfix: signed\n\n${DISCLOSURE}\n`;
  const sha = git(c.worktree, ["hash-object", "-t", "commit", "-w", "--stdin"], {}, body);
  git(c.worktree, ["update-ref", "HEAD", sha]);
  return sha;
}

test("a commit with the noreply identity, no signature and UTC dates passes with no line", (t) => {
  const c = contribution(t);
  const sha = c.commit();
  const result = checkCommits(c.check());
  assert.deepEqual(result, { ok: true, commits: [{ sha, subject: "fix: a thing", failures: [], fix: null }], lines: [] });
});

test("an author set by the shell fails the identity check and gets the amend line with the worktree", (t) => {
  const c = contribution(t);
  c.commit({ env: { GIT_AUTHOR_EMAIL: "real.person@acme.test" } });
  const result = checkCommits(c.check());
  assert.equal(result.ok, false);
  assert.deepEqual(failuresOf(result), [["identity"]]);
  assert.equal(result.commits[0].fix, `git -C ${c.worktree} commit --amend --reset-author`);
  assert.equal(result.lines.at(-1), `Fix it with: git -C ${c.worktree} commit --amend --reset-author`);
  assert.equal(JSON.stringify(result).includes("real.person"), false);
});

test("every one of the four fields is checked, so a committer set by the shell fails too", (t) => {
  for (const env of [{ GIT_COMMITTER_NAME: "Other" }, { GIT_COMMITTER_EMAIL: "o@x.test" }, { GIT_AUTHOR_NAME: "Other" }]) {
    const c = contribution(t);
    c.commit({ env });
    assert.deepEqual(failuresOf(checkCommits(c.check())), [["identity"]], JSON.stringify(env));
  }
});

test("a +0200 date fails the date check and gets the TZ=UTC amend line, and one line when the identity fails too", (t) => {
  const dateOnly = contribution(t);
  dateOnly.commit({ env: offset });
  const first = checkCommits(dateOnly.check());
  assert.deepEqual(failuresOf(first), [["date"]]);
  assert.equal(first.commits[0].fix, `TZ=UTC git -C ${dateOnly.worktree} commit --amend --reset-author --no-edit`);
  const both = contribution(t);
  both.commit({ env: { ...offset, GIT_AUTHOR_EMAIL: "real.person@acme.test" } });
  const second = checkCommits(both.check());
  assert.deepEqual(failuresOf(second), [["identity", "date"]]);
  assert.equal(second.lines.filter((line) => line.startsWith("Fix it with:")).length, 1);
  assert.equal(second.commits[0].fix, `TZ=UTC git -C ${both.worktree} commit --amend --reset-author --no-edit`);
});

test("one date at +0000 and the other at +0200 still fails", (t) => {
  const c = contribution(t);
  c.commit({ env: { GIT_AUTHOR_DATE: OFFSET_DATE } });
  assert.deepEqual(failuresOf(checkCommits(c.check())), [["date"]]);
  const d = contribution(t);
  d.commit({ env: { GIT_COMMITTER_DATE: OFFSET_DATE } });
  assert.deepEqual(failuresOf(checkCommits(d.check())), [["date"]]);
});

test("a commit with a signature header fails the signing check even when gpg cannot run and says N", (t) => {
  const c = contribution(t);
  c.commit();
  signedCommit(c);
  const result = checkCommits(c.check());
  assert.deepEqual(failuresOf(result), [["signing"], []]);
  assert.equal(result.commits[0].fix, `TZ=UTC git -C ${c.worktree} commit --amend --reset-author --no-edit --no-gpg-sign`);
  assert.equal(amendCommand({ failures: ["signing", "date"], worktree: "/w" }), "TZ=UTC git -C /w commit --amend --reset-author --no-edit --no-gpg-sign");
});

test("a signature status other than N fails every time", () => {
  const commit = { sha: "a".repeat(40), authorName: NOREPLY, authorEmail: NOREPLY, committerName: NOREPLY, committerEmail: NOREPLY, authorDate: "1 +0000", committerDate: "1 +0000", parents: "b", trailers: DISCLOSURE, message: `fix: x\n\n${DISCLOSURE}\n` };
  for (const signature of ["G", "B", "U", "X", "Y", "R", "E", ""]) assert.deepEqual(judgeCommits({ commits: [{ ...commit, signature }], noreply: NOREPLY, worktree: "/w" }).commits[0].failures, ["signing"], signature);
  assert.equal(judgeCommits({ commits: [{ ...commit, signature: "N" }], noreply: NOREPLY, worktree: "/w" }).ok, true);
  assert.deepEqual(judgeCommits({ commits: [{ ...commit, signature: "N", signed: true }], noreply: NOREPLY, worktree: "/w" }).commits[0].failures, ["signing"]);
});

test("only Assisted-by and Co-authored-by with a noreply address are allowed as trailers", (t) => {
  const messages = {
    ok: ["fix: a\n\nAssisted-by: claude:opus-4", "fix: b\n\nCo-authored-by: Claude <noreply@anthropic.com>", `fix: c\n\nAssisted-by: x:y\nCo-authored-by: Pat <${NOREPLY}>`],
    refused: ["fix: d\n\nCo-authored-by: Someone <someone@example.com>", "fix: e\n\nSigned-off-by: Agent <agent@example.com>", "fix: f\n\nReviewed-by: Boss <boss@example.com>", "fix: g\n\nAssisted-by:", "fix: h\n\nCo-authored-by: no address"],
  };
  for (const [verdict, list] of Object.entries(messages)) {
    for (const message of list) {
      const c = contribution(t);
      c.commit({ message });
      assert.deepEqual(failuresOf(checkCommits(c.check({ requireAssistedBy: false }))), [verdict === "ok" ? [] : ["trailer"]], message);
    }
  }
});

test("L6: every address of a Co-authored-by value must be allowed, in any order and in any part of the value", (t) => {
  const refused = [
    "Co-authored-by: Claude <noreply@anthropic.com>, Bob <bob@colleague.test>",
    "Co-authored-by: Bob <bob@colleague.test>, Claude <noreply@anthropic.com>",
    `Co-authored-by: Bob <bob@colleague.test>, Pat <${NOREPLY}>`,
    "Co-authored-by: bob@colleague.test <noreply@anthropic.com>",
    "Co-authored-by: Claude <noreply@anthropic.com> bob@colleague.test",
    "Assisted-by: claude:opus <bob@colleague.test>",
  ];
  const allowed = [`Co-authored-by: Claude <noreply@anthropic.com>, Pat <${NOREPLY}>`, "Co-authored-by: Claude <NoReply@Anthropic.com>"];
  for (const [verdict, list] of [["refused", refused], ["ok", allowed]]) {
    for (const trailer of list) {
      const c = contribution(t);
      c.commit({ message: `fix: x\n\n${trailer}` });
      assert.deepEqual(failuresOf(checkCommits(c.check({ requireAssistedBy: false }))), [verdict === "ok" ? [] : ["trailer"]], trailer);
    }
  }
});

test("a Signed-off-by line outside the trailer block is refused as well", (t) => {
  const c = contribution(t);
  c.commit({ message: `fix: a\n\nSigned-off-by: Agent <agent@example.com>\n\nMore text after it.\n\n${DISCLOSURE}` });
  assert.deepEqual(failuresOf(checkCommits(c.check())), [["trailer"]]);
});

test("a missing Assisted-by trailer is a disclosure failure by default and a merge is exempt", (t) => {
  const c = contribution(t);
  c.commit({ message: "fix: plain" });
  assert.deepEqual(failuresOf(checkCommits(c.check({ requireAssistedBy: false }))), [[]]);
  const asked = checkCommits(c.check());
  assert.deepEqual(failuresOf(asked), [["disclosure"]]);
  assert.equal(asked.commits[0].fix, null);
  assert.match(asked.lines.join("\n"), /has no Assisted-by trailer/);
  assert.match(asked.lines.join("\n"), /git commit --amend/);
  const d = contribution(t);
  d.commit({ message: "fix: one\n\nAssisted-by: claude:opus" });
  git(d.worktree, ["checkout", "-q", "-b", "side", d.base]);
  d.commit({ file: "b.txt", message: "fix: two\n\nAssisted-by: claude:opus" });
  git(d.worktree, ["checkout", "-q", "fix/x"]);
  git(d.worktree, ["merge", "-q", "--no-ff", "side", "-m", "merge side"]);
  assert.deepEqual(failuresOf(checkCommits(d.check())), [[], [], []]);
});

test("an Assisted-by trailer without a model is a disclosure failure and one with a model passes", (t) => {
  const bare = contribution(t);
  bare.commit({ message: "fix: no model\n\nAssisted-by: claude" });
  assert.deepEqual(failuresOf(checkCommits(bare.check())), [["disclosure"]]);
  const full = contribution(t);
  full.commit({ message: "fix: with model\n\nAssisted-by: claude:opus-4" });
  assert.deepEqual(failuresOf(checkCommits(full.check())), [[]]);
});

test("E12: the Fix line for a missing Assisted-by trailer names the detected client as the tool and leaves the model to the agent", (t) => {
  const c = contribution(t);
  c.commit({ message: "fix: no trailer" });
  const named = "Add the trailer Assisted-by: claude:<model> to its message, with your own model in place of <model>.";
  assert.ok(checkCommits({ ...c.check(), client: { id: "claude" } }).lines.includes(named));
  assert.ok(checkCommits(c.check()).lines.includes(named.replace("claude", "<tool>")));
});

test("only the commits of base..head are judged, and an empty range is a failure", (t) => {
  const c = contribution(t);
  assert.deepEqual(checkCommits(c.check()), { ok: false, commits: [], lines: ["There is no commit to send."] });
  c.commit();
  assert.equal(checkCommits(c.check()).commits.length, 1);
});

test("an older failing commit is named with the note that the amend line changes the latest commit only", (t) => {
  const c = contribution(t);
  const old = c.commit({ file: "a.txt", env: { GIT_AUTHOR_EMAIL: "real.person@acme.test" } });
  c.commit({ file: "b.txt", message: `fix: b\n\n${DISCLOSURE}` });
  const result = checkCommits(c.check());
  assert.deepEqual(failuresOf(result), [[], ["identity"]]);
  assert.equal(result.commits[1].sha, old);
  assert.equal(result.lines.length, 3);
  assert.match(result.lines[0], new RegExp(`^Commit ${old.slice(0, 7)} has an author or a committer other than your noreply address[.]$`));
  assert.match(result.lines[2], /changes the latest commit only/);
});

test("a path with a space is quoted, no command starts with cd and none holds a shell joiner", () => {
  const fix = amendCommand({ failures: ["identity"], worktree: "/Users/Ann Lee/.calmer/worktrees/github.com/ctxr-dev/calmer/fix/x" });
  assert.equal(fix, "git -C '/Users/Ann Lee/.calmer/worktrees/github.com/ctxr-dev/calmer/fix/x' commit --amend --reset-author");
  for (const failures of [["identity"], ["date"], ["identity", "date"], ["signing"]]) {
    const line = amendCommand({ failures, worktree: "/w/fix" });
    assert.equal(/^\s*cd\b/.test(line), false);
    assert.equal(/[;&|`$(]/.test(line.replace("TZ=UTC ", "")), false, line);
  }
  assert.equal(amendCommand({ failures: ["trailer", "disclosure"], worktree: "/w" }), null);
});

test("GIT_DIR in the environment cannot send the check to another repository", (t) => {
  const c = contribution(t);
  c.commit({ env: { GIT_AUTHOR_EMAIL: "real.person@acme.test" } });
  const other = sandbox(t, "other");
  git(other, ["init", "-q", "-b", "main"]);
  const env = { GIT_DIR: join(other, ".git"), GIT_WORK_TREE: other };
  assert.deepEqual(failuresOf(checkCommits(c.check({ exec: execFor(c.home, env), env }))), [["identity"]]);
});

test("a range that starts with a dash or a git that fails stops the check", (t) => {
  const c = contribution(t);
  c.commit();
  assert.throws(() => checkCommits(c.check({ base: "--output=/tmp/x" })), /do not start with a dash/);
  assert.throws(() => checkCommits(c.check({ head: "no-such-ref" })), /could not list the commits/);
  assert.throws(() => checkCommits(c.check({ noreply: "" })), /needs the noreply identity/);
});
