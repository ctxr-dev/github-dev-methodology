import assert from "node:assert/strict";
import { test } from "node:test";
import { globQualifier } from "../../plugins/calmer/skills/calmer/scripts/core/authority/glob-qualifier.mjs";
import { lex } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lexer.mjs";

const qualifierOf = (text) => {
  const { tokens } = lex(text);
  return globQualifier(tokens, tokens.findIndex((token) => token.type === "op" && token.op === "("));
};

const flagsOf = (text) => {
  const found = qualifierOf(text);
  return found && [found.skip, found.evaluates];
};

test("a plain qualifier is skipped and does not evaluate", () => {
  assert.deepEqual(flagsOf("ls *(N.om[1])"), [true, false]);
  assert.deepEqual(flagsOf("ls *(.)"), [true, false]);
});

test("an e qualifier evaluates under any delimiter and is not skipped", () => {
  assert.deepEqual(flagsOf("echo /tmp(e:'x':)"), [false, true]);
  assert.deepEqual(flagsOf("echo /tmp(eX'x'X)"), [false, true]);
});

test("a group glued to name=, a keyword or ! is never a qualifier", () => {
  for (const text of ["a=(ls)", "then(ls)", "do(ls)", "!(ls)"]) assert.equal(qualifierOf(text), null, text);
});

test("a glued group that is not a plain qualifier list is not skipped", () => {
  assert.deepEqual(flagsOf("echo *(ls -l)"), [false, false]);
});
