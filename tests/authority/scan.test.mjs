import assert from "node:assert/strict";
import { test } from "node:test";
import { lex } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lexer.mjs";
import { matchClose } from "../../plugins/calmer/skills/calmer/scripts/core/authority/scan.mjs";

const closeOf = (text) => matchClose(text, 2, "(", ")");

test("a heredoc body inside a command substitution may hold an apostrophe", () => {
  const text = "$(cat <<'EOF'\nit's fine\nEOF\n)";
  assert.equal(closeOf(text), text.length - 1);
});

test("a heredoc body inside a command substitution may hold a closing parenthesis and a double quote", () => {
  const text = '$(cat <<EOF\na ) b "c\nEOF\n)';
  assert.equal(closeOf(text), text.length - 1);
});

test("a heredoc delimiter is read in its quoted, escaped and tab-stripped spellings", () => {
  for (const [open, body, end] of [["<<'EOF'", "x'y", "EOF"], ['<<"EOF"', "x'y", "EOF"], ["<<\\EOF", "x'y", "EOF"], ["<<-EOF", "x'y", "\tEOF"], ["<< EOF", "x'y", "EOF"]]) {
    const text = `$(cat ${open}\n${body}\n${end}\n)`;
    assert.equal(closeOf(text), text.length - 1, open);
  }
});

test("two heredocs on one line are read in order", () => {
  const text = "$(cat <<A <<B\nit's\nA\nx ) y\nB\n)";
  assert.equal(closeOf(text), text.length - 1);
});

test("only a line that equals the delimiter ends the body", () => {
  const text = "$(cat <<EOF\n EOF\nEOFX\n'\nEOF\n)";
  assert.equal(closeOf(text), text.length - 1);
});

test("a here-string and an arithmetic shift are not heredocs", () => {
  const herestring = "$(cat <<<x ; echo b)";
  assert.equal(closeOf(herestring), herestring.length - 1);
  const shift = "$((1<<3))";
  assert.equal(matchClose(shift, 2, "(", ")"), shift.length - 1);
  assert.equal(closeOf("$(echo 'a' <<<'b')"), "$(echo 'a' <<<'b')".length - 1);
});

test("a heredoc that never ends leaves the substitution open", () => {
  assert.equal(closeOf("$(cat <<EOF\nabc"), -1);
  assert.equal(closeOf("$(cat <<EOF\nabc\n)"), -1);
});

test("a quote inside a body does not unbalance the commit message of a double-quoted substitution", () => {
  const text = "git commit -m \"$(cat <<'EOF'\nfix: don't crash on `null`\n\nCo-authored by it's me\nEOF\n)\"";
  const lexed = lex(text);
  assert.equal(lexed.unbalanced, false);
  assert.equal(lexed.tokens.length, 4);
  assert.equal(lexed.tokens[3].subs.length, 1);
  assert.equal(lexed.tokens[3].subs[0].kind, "$(");
  assert.match(lexed.tokens[3].subs[0].text, /^cat <<'EOF'\nfix: don't crash/);
});

test("an unquoted substitution with a heredoc is one word and the rest of the call is read", () => {
  const text = "echo $(cat <<'EOF'\nit's\nEOF\n) && git status";
  const lexed = lex(text);
  assert.equal(lexed.unbalanced, false);
  assert.deepEqual(lexed.tokens.map((token) => (token.type === "op" ? token.op : token.value.slice(0, 4))), ["echo", "$(ca", "&&", "git", "stat"]);
});
