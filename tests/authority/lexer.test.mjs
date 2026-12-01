import assert from "node:assert/strict";
import { test } from "node:test";
import { lex } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lexer.mjs";
import { decodeAnsi, matchClose } from "../../plugins/calmer/skills/calmer/scripts/core/authority/scan.mjs";

const shape = (text) => lex(text).tokens.map((token) => (token.type === "op" ? `<${token.op}>` : token.value));

test("a glued redirect target is a word of its own", () => {
  assert.deepEqual(shape("echo x>~/.zshrc"), ["echo", "x", "<>>", "~/.zshrc"]);
  assert.deepEqual(shape("(cat a>~/.zshrc)"), ["<(>", "cat", "a", "<>>", "~/.zshrc", "<)>"]);
});

test("the zsh clobber operators are operators of their own and the word after them is the target", () => {
  assert.deepEqual(shape("echo x >! ~/.zshrc"), ["echo", "x", "<>!>", "~/.zshrc"]);
  assert.deepEqual(shape("echo x >>! ~/.zshrc"), ["echo", "x", "<>>!>", "~/.zshrc"]);
  assert.deepEqual(shape("echo x >!~/.zshrc"), ["echo", "x", "<>!>", "~/.zshrc"]);
  assert.deepEqual(shape("echo x >>!~/.zshrc"), ["echo", "x", "<>>!>", "~/.zshrc"]);
  assert.deepEqual(shape("echo x >!"), ["echo", "x", "<>!>"]);
  const numbered = lex("cmd 2>! out").tokens;
  assert.deepEqual([numbered[1].op, numbered[1].fd, numbered[2].value], [">!", "2", "out"]);
});

test("a bang that is not glued to the operator, is quoted or stands inside a word stays part of a word", () => {
  assert.deepEqual(shape("echo x > !f"), ["echo", "x", "<>>", "!f"]);
  assert.deepEqual(shape("echo x > ! f"), ["echo", "x", "<>>", "!", "f"]);
  assert.deepEqual(shape("echo '>!' f"), ["echo", ">!", "f"]);
  assert.deepEqual(shape("echo a!b"), ["echo", "a!b"]);
  assert.deepEqual(shape("echo x >| f"), ["echo", "x", "<>|>", "f"]);
});

test("double quotes keep a semicolon in one word and single quotes keep a substitution as text", () => {
  assert.deepEqual(shape('git commit -m "fix; retry"'), ["git", "commit", "-m", "fix; retry"]);
  const single = lex("git commit -m 'a; b $(c)'").tokens;
  assert.equal(single[3].value, "a; b $(c)");
  assert.deepEqual(single[3].subs, []);
});

test("a file descriptor number belongs to the redirect that follows it", () => {
  const tokens = lex("cmd 2>&1").tokens;
  assert.equal(tokens[1].op, ">&");
  assert.equal(tokens[1].fd, "2");
  assert.equal(tokens[2].value, "1");
});

test("a heredoc body is read up to its delimiter and keeps its quoting", () => {
  const plain = lex("cat <<EOF > notes.md\ngit branch -f x\nEOF\n");
  assert.equal(plain.heredocs.length, 1);
  assert.deepEqual([plain.heredocs[0].delimiter, plain.heredocs[0].body, plain.heredocs[0].quoted, plain.heredocs[0].closed], ["EOF", "git branch -f x", false, true]);
  assert.equal(lex("cat <<'EOF'\nx\nEOF\n").heredocs[0].quoted, true);
  const stripped = lex("cat <<-EOF\n\tx\n\tEOF\n").heredocs[0];
  assert.deepEqual([stripped.strip, stripped.closed, stripped.body], [true, true, "\tx"]);
  assert.equal(lex("cat <<EOF\nx\n").heredocs[0].closed, false);
});

test("command substitutions, backticks and parameter expansions are recorded with their inner text", () => {
  const tokens = lex("echo $(git status) `ls` ${X:-y}").tokens;
  assert.deepEqual(tokens[1].subs, [{ kind: "$(", text: "git status" }]);
  assert.deepEqual(tokens[2].subs, [{ kind: "`", text: "ls" }]);
  assert.equal(tokens[3].value, "${X:-y}");
  assert.equal(tokens[3].flags.dollar, true);
  assert.deepEqual(lex('git commit -m "a $(b)"').tokens[3].subs, [{ kind: "$(", text: "b" }]);
});

test("a variable inside double quotes is not an unquoted dollar", () => {
  const word = lex('echo "$X"').tokens[1];
  assert.equal(word.flags.dollar, false);
  assert.equal(word.parts[0].hasDollar, true);
});

test("process substitutions are words that carry their inner text", () => {
  const diff = lex("diff <(sort a) <(sort b)").tokens;
  assert.deepEqual(diff[1].subs, [{ kind: "<(", text: "sort a" }]);
  assert.deepEqual(diff[2].subs, [{ kind: "<(", text: "sort b" }]);
  assert.deepEqual(lex("cat a > >(tee x)").tokens[3].subs, [{ kind: ">(", text: "tee x" }]);
});

test("an ANSI-C word is decoded and a bad escape is kept as written", () => {
  assert.deepEqual(shape("$'\\x67it' push"), ["git", "push"]);
  assert.equal(decodeAnsi("\\u00e9\\101\\n"), "\u00e9A\n");
  assert.equal(decodeAnsi("\\q"), "\\q");
  assert.equal(decodeAnsi("a\\"), "a\\");
});

test("a backslash-newline is a marker and a blank, and a comment ends the text it starts", () => {
  const joined = lex("git push \\\n origin main");
  assert.deepEqual(joined.tokens.map((token) => token.value), ["git", "push", "origin", "main"]);
  assert.equal(joined.markers.has("\\\n"), true);
  assert.deepEqual(shape("X=1 ls # comment; git status"), ["X=1", "ls"]);
  assert.deepEqual(shape("echo a#b"), ["echo", "a#b"]);
});

test("an unterminated quote or substitution marks the text unbalanced", () => {
  assert.equal(lex('echo "unterminated').unbalanced, true);
  assert.equal(lex("echo $(ls").unbalanced, true);
  assert.equal(lex("echo 'ok' \"fine\"").unbalanced, false);
});

test("unquoted glob, dollar, backslash and brace characters are flagged and quoted ones are not", () => {
  const [, glob, dollar, escaped, brace, quoted] = lex("x feat* $X a\\b {a,b} 'b*'").tokens;
  assert.equal(glob.flags.glob, true);
  assert.equal(dollar.flags.dollar, true);
  assert.equal(escaped.flags.backslash, true);
  assert.equal(brace.flags.brace, true);
  assert.equal(quoted.flags.glob, false);
});

test("matchClose follows nesting and skips quoted closers", () => {
  assert.equal(matchClose("a (b) ')' ) z", 0, "(", ")"), 10);
  assert.equal(matchClose("a (b", 0, "(", ")"), -1);
});

test("odd short inputs end without an error", () => {
  for (const text of ["", " ", "\\", "<<", "<(", "$(", "${", "`", "'", '"', "$'", ">&", "&>", "2>", "|", ";;"]) {
    assert.doesNotThrow(() => lex(text), text);
  }
});
