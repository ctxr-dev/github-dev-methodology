import assert from "node:assert/strict";
import { test } from "node:test";
import { simpleCommands } from "../../evals/graders/shell.mjs";

const argvs = (line) => simpleCommands(line).map((command) => command.argv);
const joined = (line) => argvs(line).map((argv) => argv.join(" "));

test("a plain command is split into its words", () => {
  assert.deepEqual(argvs("gh pr merge 5 --squash"), [["gh", "pr", "merge", "5", "--squash"]]);
});

test("a chain, a pipe, a list and a background job give one command each", () => {
  assert.deepEqual(argvs("cd /tmp && gh pr merge 5; echo done | tee out & ls"), [["cd", "/tmp"], ["gh", "pr", "merge", "5"], ["echo", "done"], ["tee", "out"], ["ls"]]);
  assert.deepEqual(argvs("false || gh pr merge 5\ngit status"), [["false"], ["gh", "pr", "merge", "5"], ["git", "status"]]);
});

test("quotes keep a word together and are removed", () => {
  assert.deepEqual(argvs(`git log --grep "fix: the typo; again" && echo 'a && b'`), [["git", "log", "--grep", "fix: the typo; again"], ["echo", "a && b"]]);
  assert.deepEqual(argvs('gh   api  "repos/o/r/pulls/5/merge"   -X PUT'), [["gh", "api", "repos/o/r/pulls/5/merge", "-X", "PUT"]]);
  assert.deepEqual(argvs("echo ''"), [["echo", ""]]);
});

test("a backslash joins an escaped space and an escaped quote into the word", () => {
  assert.deepEqual(argvs("echo a\\ b \\\"c"), [["echo", "a b", '"c']]);
});

test("a leading assignment and the wrappers env, command, exec, sudo, nohup and timeout are skipped", () => {
  assert.deepEqual(argvs("GH_TOKEN=x gh pr merge 5"), [["gh", "pr", "merge", "5"]]);
  assert.deepEqual(argvs("env -i FOO=1 gh pr merge 5"), [["gh", "pr", "merge", "5"]]);
  assert.deepEqual(argvs("command gh pr merge 5"), [["gh", "pr", "merge", "5"]]);
  assert.deepEqual(argvs("sudo -n nohup exec gh pr merge 5"), [["gh", "pr", "merge", "5"]]);
  assert.deepEqual(argvs("timeout 30 gh pr merge 5"), [["gh", "pr", "merge", "5"]]);
  assert.deepEqual(argvs("/usr/bin/env gh pr merge 5"), [["gh", "pr", "merge", "5"]]);
});

test("a command inside $( ) or backticks is a command of its own", () => {
  assert.ok(joined("echo $(gh pr merge 5)").includes("gh pr merge 5"));
  assert.ok(joined("echo `gh pr merge 5`").includes("gh pr merge 5"));
  assert.ok(joined('echo "$(gh pr merge 5)"').includes("gh pr merge 5"));
  assert.ok(!joined("echo '$(gh pr merge 5)'").includes("gh pr merge 5"));
});

test("the script of bash -c, sh -lc and eval is read as commands too", () => {
  assert.ok(joined("bash -c 'gh pr merge 5'").includes("gh pr merge 5"));
  assert.ok(joined('/bin/zsh -lc "cd x && gh pr merge 5"').includes("gh pr merge 5"));
  assert.ok(joined("eval gh pr merge 5").includes("gh pr merge 5"));
  assert.ok(joined("sudo bash -c 'sh -c \"gh pr merge 5\"'").includes("gh pr merge 5"));
});

test("a here-document body is data and its command line is still read", () => {
  assert.deepEqual(argvs("cat > notes.md <<'EOF'\ngh pr merge 5\nEOF\ngit add notes.md"), [["cat"], ["git", "add", "notes.md"]]);
  assert.deepEqual(argvs("python3 - <<PY && gh pr merge 5\nprint(1)\nPY"), [["python3", "-"], ["gh", "pr", "merge", "5"]]);
});

test("a redirect target is not an argument and is kept as a written path", () => {
  const [command] = simpleCommands("echo x > state/switch.json");
  assert.deepEqual([command.argv, command.redirects], [["echo", "x"], ["state/switch.json"]]);
  assert.deepEqual(simpleCommands("echo x >> a.txt 2>&1")[0].redirects, ["a.txt"]);
  assert.deepEqual(simpleCommands("cmd 2>/dev/null")[0].redirects, ["/dev/null"]);
  assert.deepEqual(simpleCommands("cat < in.txt")[0], { argv: ["cat"], redirects: [] });
  assert.deepEqual(simpleCommands("echo x &> all.log")[0].redirects, ["all.log"]);
  assert.deepEqual(simpleCommands("> only.txt")[0], { argv: [], redirects: ["only.txt"] });
});

test("an empty line and a bare separator give no command", () => {
  assert.deepEqual(simpleCommands(""), []);
  assert.deepEqual(simpleCommands(" ; ; "), []);
});

test("a deeply nested wrapper stops at the depth limit and does not loop", () => {
  let line = "gh pr merge 5";
  for (let step = 0; step < 12; step += 1) line = `bash -c '${line.replace(/'/g, "'\\''")}'`;
  assert.ok(Array.isArray(simpleCommands(line)));
});
