import assert from "node:assert/strict";
import { test } from "node:test";
import { findRefused } from "../../plugins/calmer/skills/calmer/scripts/core/text-classes.mjs";
import { approvedItems } from "../init/lib/copy-lint.mjs";

const BRAILLE = [0x2800, 0x28ff];
const BY_DESIGN = new Set([0x200c, 0x200d]);
const LAST_CODE_POINT = 0x10ffff;
const SURROGATES = [0xd800, 0xdfff];
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/u;

const stated = () => {
  const text = approvedItems().get("RV-1080") ?? "";
  return [...text.matchAll(/U\+([0-9A-F]{4,6})(?: to U\+([0-9A-F]{4,6}))?/g)].map((match) => [parseInt(match[1], 16), parseInt(match[2] ?? match[1], 16)]);
};
const inRange = (code, [first, last]) => code >= first && code <= last;
const around = (code) => `a${String.fromCodePoint(code)}b`;
const passes = (code, options) => findRefused(around(code), options).length === 0;
const everyCode = function* () {
  for (let code = 0; code <= LAST_CODE_POINT; code += 1) if (code < SURROGATES[0] || code > SURROGATES[1]) yield code;
};

test("the stated limit names the blank Braille cell range and some invisible code points", () => {
  const ranges = stated();
  assert.ok(ranges.some((range) => range[0] === BRAILLE[0] && range[1] === BRAILLE[1]));
  assert.ok(ranges.length >= 10);
});

test("every invisible code point that the stated limit names passes the filter, in a reply and elsewhere", () => {
  const named = stated().filter((range) => range[0] !== BRAILLE[0]);
  const refused = [];
  for (const [first, last] of named) {
    for (let code = first; code <= last; code += 1) if (!passes(code) || !passes(code, { plain: true })) refused.push(code.toString(16));
  }
  assert.deepEqual(refused, []);
});

test("every invisible code point that passes the filter is named by the stated limit", () => {
  const named = stated();
  const unnamed = [];
  for (const code of everyCode()) {
    if (BY_DESIGN.has(code) || !INVISIBLE.test(String.fromCodePoint(code)) || !passes(code)) continue;
    if (!named.some((range) => inRange(code, range))) unnamed.push(code.toString(16));
  }
  assert.deepEqual(unnamed, []);
});

test("a reply refuses the whole Braille range and any other text keeps it", () => {
  const kept = [];
  const taken = [];
  for (let code = BRAILLE[0]; code <= BRAILLE[1]; code += 1) {
    if (!passes(code, { plain: true })) taken.push(code);
    if (passes(code)) kept.push(code);
  }
  assert.equal(taken.length, BRAILLE[1] - BRAILLE[0] + 1);
  assert.equal(kept.length, BRAILLE[1] - BRAILLE[0] + 1);
});
