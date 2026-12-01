import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ConvertError, convertRegex } from "../tools/secrets/convert.mjs";
import { literalsOf } from "../tools/secrets/rules.mjs";

const CASES = JSON.parse(readFileSync(new URL("../fixtures/secrets/converter/cases.json", import.meta.url), "utf8"));

for (const entry of CASES.convert) {
  test(`converter: ${entry.name}`, () => {
    const { regex, flags } = convertRegex(entry.input);
    assert.equal(flags, entry.flags);
    const tester = new RegExp(regex, flags);
    for (const text of entry.match) assert.ok(tester.test(text), `${JSON.stringify(text)} must match ${regex}`);
    for (const text of entry.noMatch) assert.ok(!tester.test(text), `${JSON.stringify(text)} must not match ${regex}`);
  });
}

test("a scoped flag leaves no modifier in the result, so the rule needs no modifier support", () => {
  const { regex, flags } = convertRegex("(?i:abc)");
  assert.equal(flags, "");
  assert.ok(!/\(\?[a-zA-Z-]+[:)]/.test(regex), regex);
  assert.ok(new RegExp(regex).test("ABC"));
});

for (const input of CASES.refuse) {
  test(`converter refuses ${JSON.stringify(input)}`, () => {
    assert.throws(() => convertRegex(input), ConvertError);
  });
}

test("the converter only ever fails with a ConvertError, whatever the input", () => {
  const pieces = ["(", ")", "[", "]", "\\", "?", "*", "+", "{", "}", "|", "(?", "(?P<", "[[:", ":]]", "\\Q", "\\x{", "\\p", "(?i:", "(?#", "a", "-", "^", "$"];
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648);
  for (let round = 0; round < 400; round += 1) {
    const input = Array.from({ length: 1 + (next() % 8) }, () => pieces[next() % pieces.length]).join("");
    try {
      convertRegex(input);
    } catch (error) {
      assert.ok(error instanceof ConvertError, `${JSON.stringify(input)} threw ${error}`);
    }
  }
});

test("a literal is taken only from text that every match must contain", () => {
  assert.deepEqual(literalsOf("\\bghp_[A-Za-z0-9]{36}\\b"), ["ghp_"]);
  assert.deepEqual(literalsOf("(?:ghp|gho)_[a-z]{10}"), []);
  assert.deepEqual(literalsOf("abcd|wxyz[0-9]+"), ["abcd", "wxyz"]);
  assert.deepEqual(literalsOf("ab[0-9]{3}"), []);
  assert.deepEqual(literalsOf("key=\\.abc?d[0-9]"), ["key=.ab"]);
  assert.deepEqual(literalsOf("(a+)+@@@"), ["@@@"]);
});
