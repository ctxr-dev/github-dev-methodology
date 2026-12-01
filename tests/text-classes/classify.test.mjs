import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { classify, isPictographic } from "../../plugins/calmer/skills/calmer/scripts/core/text-classes.mjs";
import { REPO_ROOT } from "../seams/lib/tmp.mjs";

const samples = JSON.parse(readFileSync(join(REPO_ROOT, "tests/fixtures/text-classes/samples.json"), "utf8"));
const char = (label) => String.fromCodePoint(Number.parseInt(label.slice(2), 16));

test("classify returns the general category of every pinned sample", () => {
  let checked = 0;
  for (const [category, labels] of Object.entries(samples.classes)) {
    for (const label of labels) {
      const code = Number.parseInt(label.slice(2), 16);
      const text = code >= 0xd800 && code <= 0xdfff ? String.fromCharCode(code) : char(label);
      assert.equal(classify(text), category, `${label} is ${category}`);
      checked += 1;
    }
  }
  assert.ok(checked > 100);
});

test("the sample fixture covers all thirty general categories", () => {
  assert.equal(Object.keys(samples.classes).length, 30);
});

test("classify reads the first code point of a longer string", () => {
  assert.equal(classify("😀 and more"), "So");
  assert.equal(classify("Abc"), "Lu");
  assert.equal(classify("\u0301a"), "Mn");
});

test("classify treats a lone surrogate as Cs and a pair as its astral character", () => {
  assert.equal(classify("\ud800"), "Cs");
  assert.equal(classify("\udc00x"), "Cs");
  assert.equal(classify("\ud83d\ude00"), "So");
});

test("classify refuses an empty string and a value that is not a string", () => {
  assert.throws(() => classify(""), TypeError);
  assert.throws(() => classify(65), TypeError);
  assert.throws(() => classify(undefined), TypeError);
});

test("the pictographic flag follows the pinned samples", () => {
  for (const label of samples.pictographic) assert.equal(isPictographic(char(label)), true, label);
  for (const label of samples.notPictographic) assert.equal(isPictographic(char(label)), false, label);
});

test("every code point has a class, including the last of the last plane", () => {
  for (const code of [0, 0x7f, 0xd7ff, 0xe000, 0xffff, 0x10000, 0x10ffff]) {
    const text = code >= 0xd800 && code <= 0xdfff ? String.fromCharCode(code) : String.fromCodePoint(code);
    assert.match(classify(text), /^[A-Z][a-z]$/);
  }
});
