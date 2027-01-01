import assert from "node:assert/strict";
import { test } from "node:test";
import { expandedWords } from "../../plugins/calmer/skills/calmer/scripts/core/authority/brace-lists.mjs";
import { readWord } from "../../plugins/calmer/skills/calmer/scripts/core/authority/words.mjs";

const raws = (text, limit) => {
  const words = expandedWords(readWord(text, 0).word, limit);
  return words.map((word) => word.raw);
};

const EXPANDS = [
  ["{a,b}", ["a", "b"]],
  ["x{,}", ["x", "x"]],
  ["{,a}", ["a"]],
  ["{,}", []],
  ["{a,}", ["a"]],
  ["x{a}y", ["x{a}y"]],
  ["{a}{b,c}", ["{a}b", "{a}c"]],
  ["{a,b}{c,d}", ["ac", "ad", "bc", "bd"]],
  ["{a,{b,c}}", ["a", "b", "c"]],
  ["{a,b{c,d}}", ["a", "bc", "bd"]],
  ["{a,b}}", ["a}", "b}"]],
  ["a{b,c}{d", ["ab{d", "ac{d"]],
  ["{1..3}", ["1", "2", "3"]],
  ["{3..1}", ["3", "2", "1"]],
  ["{a..c}", ["a", "b", "c"]],
  ["{c..a}", ["c", "b", "a"]],
  ["{-2..2}", ["-2", "-1", "0", "1", "2"]],
  ["{1..10..3}", ["1", "4", "7", "10"]],
  ["{a..e..2}", ["a", "c", "e"]],
  ["{5..5}", ["5"]],
  ["{1..3}{a,b}", ["1a", "1b", "2a", "2b", "3a", "3b"]],
  ["{a,{1..3}}", ["a", "1", "2", "3"]],
  ["pu{s..s}h", ["push"]],
  ["\\{a,b}", ["\\{a,b}"]],
  ["{a\\,b,c}", ["a\\,b", "c"]],
  ["'{a,b}'", ["'{a,b}'"]],
  ['"{a,b}"', ['"{a,b}"']],
  ['{a,"b,c"}', ["a", '"b,c"']],
  ['{a,b}"x"', ['a"x"', 'b"x"']],
  ["{a,$(echo q,r)}", ["a", "$(echo q,r)"]],
  ["{a,${X:-q,r}}", ["a", "${X:-q,r}"]],
  ["$X{a,b}", ["$Xa", "$Xb"]],
  ["{a,b}/{c,d}", ["a/c", "a/d", "b/c", "b/d"]],
  ["{~+,x}/a", ["./a", "x/a"]],
  ["~+", ["."]],
  ["~+/x", ["./x"]],
  ["~+x", ["~+x"]],
  ["~-", ["~-"]],
  ["'~+'", ["'~+'"]],
  ["{1..3,5}x{", ["1..3x{", "5x{"]],
  ["{}", ["{}"]],
  ["{a}", ["{a}"]],
  ["@{1}", ["@{1}"]],
];

for (const [text, want] of EXPANDS) {
  test(`${text} expands like bash`, () => {
    assert.deepEqual(raws(text), want);
  });
}

const KEPT_AS_WRITTEN = ["{a{b,c}}", "{{a,b}}", "{{a,b}", "{a,b{c,d}", "{01..03}", "{+1..3}", "{1..a}", "{A..e}", "{1..}", "{..3}", "{1..3..0}", "{1..3..-1}", "{ab..cd}", "{1.0..3}"];

for (const text of KEPT_AS_WRITTEN) {
  test(`${text} cannot be expanded with certainty, so the word is kept and stays unreadable`, () => {
    const word = readWord(text, 0).word;
    const [kept, ...more] = expandedWords(word);
    assert.equal(more.length, 0);
    assert.equal(kept.unreadable, true);
  });
}

test("an expansion past the alternative limit keeps the word and stays unreadable", () => {
  const word = readWord("{1..300}", 0).word;
  const [kept, ...more] = expandedWords(word, 256);
  assert.equal(more.length, 0);
  assert.equal(kept.unreadable, true);
  assert.equal(raws("{1..256}", 256).length, 256);
});

test("nested lists that multiply past the limit keep the word", () => {
  const text = "{a,b}".repeat(12);
  const [kept, ...more] = expandedWords(readWord(text, 0).word, 256);
  assert.equal(more.length, 0);
  assert.equal(kept.raw, text);
});

test("every alternative keeps the span of the word it came from", () => {
  const word = readWord("x{a,b}", 0).word;
  word.start = 7;
  word.end = 13;
  for (const made of expandedWords(word)) assert.deepEqual([made.start, made.end], [7, 13]);
});

test("a sequence far past the limit is held without being built", () => {
  for (const text of ["{1..4294967296}", "{a..z..0}", "{1..99999999999999999999}"]) {
    assert.doesNotThrow(() => expandedWords(readWord(text, 0).word), text);
    const [kept, ...more] = expandedWords(readWord(text, 0).word);
    assert.equal(more.length, 0, text);
    assert.equal(kept.raw, text);
    assert.equal(kept.flags.unexpandable, true, text);
  }
});

test("a tilde form that names the previous or a stacked directory is held because the hook cannot know it", () => {
  for (const text of ["~-", "~-/x", "~+1", "~2/x", "{~-,x}"]) {
    const made = expandedWords(readWord(text, 0).word);
    assert.equal(made.some((word) => word.flags.unexpandable === true), true, text);
  }
  assert.equal(expandedWords(readWord("~+", 0).word)[0].flags.unexpandable, undefined);
});
