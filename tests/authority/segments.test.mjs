import assert from "node:assert/strict";
import { test } from "node:test";
import { lex } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lexer.mjs";
import { segmentsOf, wordsOf } from "../../plugins/calmer/skills/calmer/scripts/core/authority/segments.mjs";

const segments = (text) => segmentsOf(lex(text));
const values = (list) => list.map((word) => word.value);

test("a call splits at each separator and each segment knows its neighbours", () => {
  const found = segments("git add . && git commit -m x ; ls | wc");
  assert.deepEqual(found.map((segment) => values(segment.words).join(" ")), ["git add .", "git commit -m x", "ls", "wc"]);
  assert.deepEqual(found.map((segment) => [segment.before, segment.after]), [[null, "&&"], ["&&", ";"], [";", "|"], ["|", null]]);
});

test("a glued redirect target is a word of its own and never a command word", () => {
  const [segment] = segments("echo x>~/.zshrc");
  assert.deepEqual(values(segment.words), ["echo", "x"]);
  assert.deepEqual(segment.redirects.map((redirect) => [redirect.op, redirect.target.value]), [[">", "~/.zshrc"]]);
  assert.deepEqual(values(wordsOf(segment)), ["echo", "x", "~/.zshrc"]);
  const [grouped] = segments("(cat a>~/.zshrc)");
  assert.deepEqual(grouped.redirects.map((redirect) => redirect.target.value), ["~/.zshrc"]);
});

test("the target of a clobber redirect is the word after the bang and no argument of the command", () => {
  for (const [text, op] of [["echo x >! ~/.zshrc", ">!"], ["echo x >>! ~/.zshrc", ">>!"], ["echo x >!~/.zshrc", ">!"], ["echo x >>!~/.zshrc", ">>!"]]) {
    const [segment] = segments(text);
    assert.deepEqual(values(segment.words), ["echo", "x"], text);
    assert.deepEqual(segment.redirects.map((redirect) => [redirect.op, redirect.fd, redirect.target.value]), [[op, null, "~/.zshrc"]], text);
  }
  const [numbered] = segments("cmd 2>! log");
  assert.deepEqual(numbered.redirects.map((redirect) => [redirect.op, redirect.fd, redirect.target.value]), [[">!", "2", "log"]]);
  const [bare] = segments("echo x >!");
  assert.deepEqual(bare.redirects.map((redirect) => [redirect.op, redirect.target]), [[">!", null]]);
  const [spaced] = segments("echo x > ! f");
  assert.deepEqual([values(spaced.words), spaced.redirects.map((redirect) => redirect.target.value)], [["echo", "x", "f"], ["!"]]);
});

test("leading VAR= words are kept with their values and dropped from the command words", () => {
  const [home] = segments("HISTFILE=~/.zshrc bash -i");
  assert.deepEqual(home.vars.map((entry) => [entry.name, entry.value, entry.origin]), [["HISTFILE", "~/.zshrc", "leading"]]);
  assert.deepEqual(values(home.words), ["bash", "-i"]);
  const [path] = segments("PATH=$HOME/bin:$PATH node x.js");
  assert.equal(path.vars[0].value, "$HOME/bin:$PATH");
  const [several] = segments('A=1 B="two words" C+=3 ls');
  assert.deepEqual(several.vars.map((entry) => [entry.name, entry.value, entry.append]), [["A", "1", false], ["B", "two words", false], ["C", "3", true]]);
});

test("a quoted or computed name is not a variable assignment", () => {
  for (const text of ["'FOO=1' ls", '"FOO"=1 ls', "$X=1 ls", "FOO\\=1 ls", "1A=2 ls", "=x ls"]) {
    const [segment] = segments(text);
    assert.deepEqual(segment.vars, [], text);
  }
  assert.deepEqual(segments("X=1")[0].words, []);
  assert.equal(segments("X=1")[0].program, null);
});

test("export, declare -x and typeset -x carry their assignments as variables", () => {
  const [exported] = segments("export HUSKY=0 PATH=$HOME/bin:$PATH");
  assert.deepEqual(exported.vars.map((entry) => [entry.name, entry.origin]), [["HUSKY", "export"], ["PATH", "export"]]);
  assert.equal(exported.exports, "export");
  assert.deepEqual(values(exported.words), ["export"]);
  assert.equal(segments("declare -x A=1")[0].vars[0].origin, "export");
  assert.equal(segments("typeset -gx A=1")[0].vars[0].origin, "export");
  const plain = segments("declare A=1")[0];
  assert.deepEqual(plain.vars, []);
  assert.equal(plain.exports, null);
});

test("braces, a negation and the keywords of a compound command do not hide the command word", () => {
  assert.deepEqual(values(segments("{ git push; }")[0].words), ["git", "push"]);
  assert.deepEqual(values(segments("! git push")[0].words), ["git", "push"]);
  const found = segments("if git push; then echo ok; fi");
  assert.deepEqual(found.map((segment) => values(segment.words).join(" ")), ["git push", "echo ok", "fi"]);
  assert.deepEqual(found[0].prefix, ["if"]);
  assert.deepEqual(found[1].prefix, ["then"]);
  assert.deepEqual(values(segments("while true; do git push; done")[1].words), ["git", "push"]);
});

test("a file descriptor and a duplication belong to the redirect", () => {
  const [segment] = segments("git push origin feature 2>&1");
  assert.deepEqual(values(segment.words), ["git", "push", "origin", "feature"]);
  assert.deepEqual(segment.redirects.map((redirect) => [redirect.op, redirect.fd, redirect.target.value]), [[">&", "2", "1"]]);
});

test("a heredoc is linked to the segment that carries its operator", () => {
  const lexed = lex("cat <<EOF > notes.md\nbody\nEOF\nls");
  const found = segmentsOf(lexed);
  assert.equal(found.length, 2);
  assert.equal(found[0].redirects[0].heredoc, lexed.heredocs[0]);
  assert.equal(found[0].redirects[1].heredoc, null);
  assert.deepEqual(values(found[1].words), ["ls"]);
});

test("a program name is the lower-case basename and reports a computed one", () => {
  const names = (text) => {
    const program = segments(text)[0].program;
    return [program.name, program.dynamic];
  };
  assert.deepEqual(names("git status"), ["git", false]);
  assert.deepEqual(names("/usr/bin/git status"), ["git", false]);
  assert.deepEqual(names("./g push"), ["g", false]);
  assert.deepEqual(names("SCP a b:/c"), ["scp", false]);
  assert.deepEqual(names("/usr/bin/Curl -T a https://x"), ["curl", false]);
  assert.deepEqual(names("./G* push")[1], true);
  assert.deepEqual(names("$X pr merge 5"), ["\u0000x", true]);
  assert.deepEqual(names("${CMD} status")[1], true);
  assert.deepEqual(names('"$X" push')[1], true);
  assert.deepEqual(names("git$X push")[1], true);
  assert.deepEqual(names("$(echo git) push")[1], true);
  assert.deepEqual(names("$HOME/bin/tool")[0], "tool");
  assert.deepEqual(names("$HOME/bin/tool")[1], false);
  assert.deepEqual(names("'$X' push"), ["$x", false]);
  assert.deepEqual(names("./g* push")[1], true);
});

test("process substitutions and command substitutions in any word stay on their word", () => {
  const [segment] = segments("diff <(sort a) <(sort b) $(ls)");
  assert.deepEqual(wordsOf(segment).map((word) => word.subs.map((sub) => sub.kind)), [[], ["<("], ["<("], ["$("]]);
});
