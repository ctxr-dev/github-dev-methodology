import assert from "node:assert/strict";
import { test } from "node:test";
import { githubCommand, shellCommandsOfCode } from "../../plugins/calmer/omp/commands.js";

test("a command string is taken from every sh() literal of an eval cell", () => {
  assert.deepEqual(shellCommandsOfCode('await sh("git push --force origin feature");'), ["git push --force origin feature"]);
  assert.deepEqual(shellCommandsOfCode("sh('ls -la')\nsh('git status')"), ["ls -la", "git status"]);
  assert.deepEqual(shellCommandsOfCode("const out = await sh(`gh pr merge 5`);"), ["gh pr merge 5"]);
  assert.deepEqual(shellCommandsOfCode('sh("""git push\n  origin feature""")'), ["git push\n  origin feature"]);
  assert.deepEqual(shellCommandsOfCode("sh('git commit -m \\'x\\'')"), ["git commit -m 'x'"]);
  assert.deepEqual(shellCommandsOfCode('sh("echo a\\nb")'), ["echo a\nb"]);
  assert.deepEqual(shellCommandsOfCode('sh("git push", "/tmp/work", 5000)'), ["git push"]);
  assert.deepEqual(shellCommandsOfCode('sh( "ls" )'), ["ls"]);
});

test("a tagged template keeps its interpolation as text so the lock still sees the verb", () => {
  assert.deepEqual(shellCommandsOfCode("await sh`git push --force ${branch}`"), ["git push --force ${branch}"]);
  assert.deepEqual(shellCommandsOfCode("sh(`git push ${branch}`)"), ["git push ${branch}"]);
});

test("an sh() call whose argument is not one literal gives no command, which is the stated limit", () => {
  for (const code of ["sh(cmd)", "sh(command + ' --force')", 'sh("git " + "push")', "require('node:child_process').execSync('git push')", "tool.bash({ command: 'git push' })", "", "1 + 1", 'sh("")', 'sh("   ")', 'sh("unterminated']) {
    assert.deepEqual(shellCommandsOfCode(code), [], code);
  }
});

test("a name that only ends in sh is not the sh helper", () => {
  assert.deepEqual(shellCommandsOfCode('bash("git push")'), []);
  assert.deepEqual(shellCommandsOfCode('flush("git push")'), []);
  assert.deepEqual(shellCommandsOfCode('mysh("git push")'), []);
});

test("a non-string code value gives no command and never throws", () => {
  for (const code of [undefined, null, 5, {}, ["sh('ls')"]]) assert.deepEqual(shellCommandsOfCode(code), []);
});

test("a github call becomes the gh or git command that it runs", () => {
  assert.equal(githubCommand({ op: "pr_create", repo: "o/r" }), "gh pr create --repo 'o/r'");
  assert.equal(githubCommand({ op: "pr_create" }), "gh pr create");
  assert.equal(githubCommand({ op: "pr_create", base: "main", head: "feat/x", draft: true, title: "A b", reviewer: ["a", "b"] }), "gh pr create --base 'main' --head 'feat/x' --draft --title 'A b' --reviewer 'a' --reviewer 'b'");
  assert.equal(githubCommand({ op: "pr_push" }), "git push origin HEAD");
  assert.equal(githubCommand({ op: "pr_push", branch: "feat/x", forceWithLease: true }), "git push --force-with-lease origin 'feat/x'");
  assert.equal(githubCommand({ op: "pr_checkout", repo: "o/r", pr: ["4", "5"], force: true }), "gh pr checkout '4' '5' --repo 'o/r' --force");
  assert.equal(githubCommand({ op: "pr_checkout", pr: "4" }), "gh pr checkout '4'");
});

test("a quote in a field cannot leave its quoting", () => {
  assert.equal(githubCommand({ op: "pr_push", branch: "x'; rm -rf ~; '" }), "git push origin 'x'\\''; rm -rf ~; '\\'''");
});

test("an operation that is not known is still judged as a gh command, and a read is not", () => {
  assert.equal(githubCommand({ op: "pr_merge", repo: "o/r" }), "gh pr merge --repo 'o/r'\n$(unreadable github call)");
  assert.equal(githubCommand({ op: "issue_close" }), "gh issue close\n$(unreadable github call)");
  for (const op of ["repo_view", "file_read", "run_watch", "search_issues", "search_prs", "search_code", "search_commits", "search_repos"]) assert.equal(githubCommand({ op, repo: "o/r" }), null, op);
  for (const input of [undefined, null, {}, { op: 5 }, { op: null }, { op: "" }]) assert.equal(githubCommand(input), null);
});
