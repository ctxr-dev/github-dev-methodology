import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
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

const TICK = "`";
const UNREADABLE_EVAL = "$(unreadable eval call)";
const LINE_ENDS = Object.freeze(["\n", "\r\n", "\r", "\u2028", "\u2029"]);
const javaScriptValueOf = (literal) => vm.runInNewContext(literal);
const readFromCallForm = (literal) => shellCommandsOfCode(`sh(${literal})`);
const readFromTaggedForm = (body) => shellCommandsOfCode(`sh${TICK}${body}${TICK}`);

test("a quoted string or a template in the call form is decoded the way JavaScript decodes it", () => {
  const literals = [
    String.raw`"a\x20b\x7Ac"`,
    String.raw`'a\x20b'`,
    String.raw`"a\u0020b\u007Ac"`,
    String.raw`"a\u{20}b\u{7a}c\u{0000000020}d"`,
    String.raw`"\u{1F600}\uD83D\uDE00\u{10FFFF}x"`,
    String.raw`"a\bb\fc\vd\ne\tf\rg"`,
    String.raw`"\040\40\0\00\000\101\377\12x"`,
    String.raw`"\8\9\08x\408\478"`,
    String.raw`"a\qb\\d\'e\"f"`,
    String.raw`'a\040b\'c'`,
    `${TICK}a\\x20b\\u{20}c\\u0020d${TICK}`,
    `${TICK}a\\\${b}c${TICK}`,
    `${TICK}a\\ b\\.c\\#d\\$e\\\`f${TICK}`,
    ...LINE_ENDS.flatMap((end) => [`"a\\${end}b"`, `'a\\${end}b'`, `${TICK}a\\${end}b${TICK}`]),
  ];
  for (const literal of literals) assert.deepEqual(readFromCallForm(literal), [javaScriptValueOf(literal)], JSON.stringify(literal));
});

test("a tagged template is taken as written, because sh passes its text to the shell without decoding it", () => {
  const bodies = [
    String.raw`a\x20b\u0020c\040d\ne\"f\\g\ h`,
    String.raw`echo \"; git push origin feat/x; echo \"`,
    String.raw`echo \\; git push origin feat/x`,
    String.raw`a\xZZb\u{110000}c\u{20d`,
    "a \\\nb ${c} d",
  ];
  for (const body of bodies) assert.deepEqual(readFromTaggedForm(body), [body], JSON.stringify(body));
});

test("a string with an escape that JavaScript rejects is one unreadable command, and the other commands stay", () => {
  const bodies = [String.raw`a\xZZb`, String.raw`a\x2gb`, String.raw`a\x`, String.raw`a\u12b`, String.raw`a\u{}b`, String.raw`a\u{110000}b`, String.raw`a\u{20b`, String.raw`a\u{ZZ}b`, String.raw`a\uD83Db\u`];
  for (const body of bodies) {
    for (const quote of ['"', "'", TICK]) {
      assert.throws(() => javaScriptValueOf(`${quote}${body}${quote}`), { name: "SyntaxError" }, body);
      assert.deepEqual(readFromCallForm(`${quote}${body}${quote}`), [UNREADABLE_EVAL], `${quote}${body}${quote}`);
    }
  }
  assert.deepEqual(shellCommandsOfCode(String.raw`sh("ls"); sh("a\xZZ"); sh("git status")`), ["ls", UNREADABLE_EVAL, "git status"]);
});

test("an escape that Python reads another way than JavaScript is one unreadable command", () => {
  const pythonOnly = [String.raw`a\N{SPACE}b`, String.raw`a\U00000020b`, String.raw`a\ab`, String.raw`a\400b`, String.raw`a\477b`, String.raw`a\777b`];
  const keptByPython = [String.raw`a\#b`, String.raw`a\<b`, String.raw`a\ b`, String.raw`a\$b`, String.raw`a\/b`, String.raw`a\.b`, String.raw`a\-b`, String.raw`a\_b`];
  for (const body of [...pythonOnly, ...keptByPython]) {
    for (const quote of ['"', "'", '"""', "'''"]) assert.deepEqual(readFromCallForm(`${quote}${body}${quote}`), [UNREADABLE_EVAL], `${quote}${body}${quote}`);
  }
  for (const body of pythonOnly) assert.deepEqual(readFromCallForm(`${TICK}${body}${TICK}`), [UNREADABLE_EVAL], `${TICK}${body}${TICK}`);
  for (const body of keptByPython) assert.deepEqual(readFromCallForm(`${TICK}${body}${TICK}`), [javaScriptValueOf(`${TICK}${body}${TICK}`)], `${TICK}${body}${TICK}`);
});

test("a carriage return in a triple-quoted string is read as the line feed that Python makes of it", () => {
  for (const quote of ['"""', "'''"]) {
    for (const end of ["\r", "\r\n"]) assert.deepEqual(readFromCallForm(`${quote}a${end}b${quote}`), ["a\nb"], `${quote} ${JSON.stringify(end)}`);
  }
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

test("a carriage return or a carriage return with a line feed in a template is the line feed that JavaScript makes of it", () => {
  for (const raw of ["\r", "\r\n"]) {
    const literal = `${TICK}a${raw}b${TICK}`;
    assert.deepEqual(readFromCallForm(literal), [javaScriptValueOf(literal)], JSON.stringify(raw));
    assert.deepEqual(readFromCallForm(literal), ["a\nb"], JSON.stringify(raw));
    assert.deepEqual(readFromTaggedForm(`a${raw}b`), ["a\nb"], JSON.stringify(raw));
  }
});

test("a legacy octal escape or an escaped 8 or 9 in a template is one unreadable command, because JavaScript rejects it there", () => {
  const bodies = [String.raw`a\040b`, String.raw`a\1b`, String.raw`a\7b`, String.raw`a\00b`, String.raw`a\01b`, String.raw`a\08b`, String.raw`a\09b`, String.raw`a\8b`, String.raw`a\9b`];
  for (const body of bodies) {
    assert.throws(() => javaScriptValueOf(`${TICK}${body}${TICK}`), { name: "SyntaxError" }, body);
    assert.deepEqual(readFromCallForm(`${TICK}${body}${TICK}`), [UNREADABLE_EVAL], body);
    assert.deepEqual(readFromCallForm(`"${body}"`), [javaScriptValueOf(`"${body}"`)], body);
  }
  assert.deepEqual(readFromCallForm(`${TICK}a\\0${TICK}`), ["a\0"]);
  assert.deepEqual(readFromCallForm(`${TICK}a\\0b${TICK}`), ["a\0b"]);
});
