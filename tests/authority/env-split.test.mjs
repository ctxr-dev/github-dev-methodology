import assert from "node:assert/strict";
import { test } from "node:test";
import { envWordText, splitEnvString } from "../../plugins/calmer/skills/calmer/scripts/core/authority/env-split.mjs";

const texts = (input, shellExpanded = false) => splitEnvString(input, shellExpanded).map((word) => word.text);
const dynamics = (input, shellExpanded = false) => splitEnvString(input, shellExpanded).map((word) => word.dynamic);

test("env -S splits on blanks, tabs and newlines like the real env", () => {
  assert.deepEqual(texts("printf [%s] a b"), ["printf", "[%s]", "a", "b"]);
  assert.deepEqual(texts("printf\t[%s]\ta\tb"), ["printf", "[%s]", "a", "b"]);
  assert.deepEqual(texts("printf [%s]\na"), ["printf", "[%s]", "a"]);
  assert.deepEqual(texts("  a   b  "), ["a", "b"]);
  assert.deepEqual(texts(""), []);
  assert.deepEqual(texts("   "), []);
});

test("a backslash and an underscore is a separator outside quotes and a space inside double quotes", () => {
  assert.deepEqual(texts("printf [%s] a\\_b\\_c"), ["printf", "[%s]", "a", "b", "c"]);
  assert.deepEqual(texts('printf [%s] "a\\_b" c'), ["printf", "[%s]", "a b", "c"]);
  assert.deepEqual(texts("git\\_push\\_--force"), ["git", "push", "--force"]);
});

test("single quotes keep everything except a backslash before a backslash or a quote", () => {
  assert.deepEqual(texts("printf [%s] 'a b' c"), ["printf", "[%s]", "a b", "c"]);
  assert.deepEqual(texts("printf [%s] 'a\\_b' c"), ["printf", "[%s]", "a\\_b", "c"]);
  assert.deepEqual(texts("'a\\\\b'"), ["a\\b"]);
  assert.deepEqual(texts("'a\\'b' c"), ["a'b", "c"]);
  assert.deepEqual(texts("'a\\nb'"), ["a\\nb"]);
});

test("double quotes keep blanks and read the escapes of env", () => {
  assert.deepEqual(texts('"a b" c'), ["a b", "c"]);
  assert.deepEqual(texts('"a\\"b" c'), ['a"b', "c"]);
  assert.deepEqual(texts('"a\\\\b" c'), ["a\\b", "c"]);
  assert.deepEqual(texts('"a\\$b" c'), ["a$b", "c"]);
  assert.deepEqual(texts('"a\\#b" c'), ["a#b", "c"]);
  assert.deepEqual(texts('"a\\nb" c'), ["a\nb", "c"]);
  assert.deepEqual(texts('a"b c"d'), ["ab cd"]);
  assert.deepEqual(texts('"" x'), ["", "x"]);
  assert.deepEqual(texts("\"a'b\" c"), ["a'b", "c"]);
});

test("a hash starts a comment only at the start of a word and a backslash c ends the string", () => {
  assert.deepEqual(texts("echo a #b c"), ["echo", "a"]);
  assert.deepEqual(texts("echo a#b c"), ["echo", "a#b", "c"]);
  assert.deepEqual(texts("echo ''#b"), ["echo", "#b"]);
  assert.deepEqual(texts("# git push"), []);
  assert.deepEqual(texts("echo a\\cb c"), ["echo", "a"]);
});

test("outside quotes a backslash before a control letter, a quote, a hash, a dollar or a backslash gives that character", () => {
  assert.deepEqual(texts("a\\nb"), ["a\nb"]);
  assert.deepEqual(texts("a\\tb"), ["a\tb"]);
  assert.deepEqual(texts("a\\\\b"), ["a\\b"]);
  assert.deepEqual(texts("a\\#b"), ["a#b"]);
  assert.deepEqual(texts("a\\$b"), ["a$b"]);
  assert.deepEqual(texts("a\\'b"), ["a'b"]);
  assert.deepEqual(texts('a\\"b'), ['a"b']);
  assert.deepEqual(dynamics("a\\$b"), [false]);
});

test("a sequence that the real env refuses is kept as written so that it is still judged", () => {
  assert.deepEqual(texts("a\\xb"), ["a\\xb"]);
  assert.deepEqual(texts("a\\"), ["a\\"]);
  assert.deepEqual(texts('printf "a b'), ["printf", "a b"]);
  assert.deepEqual(texts("printf 'a b"), ["printf", "a b"]);
  assert.deepEqual(texts('"a\\cb"'), ["a"]);
});

test("a dollar expansion makes the word dynamic and the other words stay known", () => {
  assert.deepEqual(dynamics("git push"), [false, false]);
  assert.deepEqual(dynamics("${A} push"), [true, false]);
  assert.deepEqual(dynamics("x${HOME}y push"), [true, false]);
  assert.deepEqual(dynamics('"x${HOME}y" push'), [true, false]);
  assert.deepEqual(dynamics("$A push"), [true, false]);
  assert.deepEqual(dynamics("echo $A"), [false, true]);
  assert.deepEqual(dynamics("echo `x`"), [false, true]);
});

test("a string that the calling shell expanded marks every word that holds a shell pattern as dynamic", () => {
  assert.deepEqual(dynamics("git push *.c", false), [false, false, false]);
  assert.deepEqual(dynamics("git push *.c", true), [false, false, true]);
  assert.deepEqual(dynamics("git push ~/x", true), [false, false, true]);
  assert.deepEqual(dynamics("git{,x} push", true), [true, false]);
  assert.deepEqual(dynamics("git push a?", true), [false, false, true]);
  assert.deepEqual(dynamics("git push [ab]", true), [false, false, true]);
});

test("a word is written back as shell text that reads as that one word", () => {
  assert.equal(envWordText({ text: "git", dynamic: false }), "git");
  assert.equal(envWordText({ text: "--force", dynamic: false }), "--force");
  assert.equal(envWordText({ text: "a=1", dynamic: false }), "a=1");
  assert.equal(envWordText({ text: "a b", dynamic: false }), "'a b'");
  assert.equal(envWordText({ text: "it's", dynamic: false }), "'it'\\''s'");
  assert.equal(envWordText({ text: "", dynamic: false }), "''");
  assert.equal(envWordText({ text: "#x", dynamic: false }), "'#x'");
  assert.equal(envWordText({ text: "a;b", dynamic: false }), "'a;b'");
  assert.equal(envWordText({ text: "$(x)", dynamic: false }), "'$(x)'");
  assert.equal(envWordText({ text: "a\nb", dynamic: false }), "'a\nb'");
  assert.match(envWordText({ text: "${A}", dynamic: true }), /^"\$\w+"$/);
});
