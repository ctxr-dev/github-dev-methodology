import assert from "node:assert/strict";
import test from "node:test";
import { growth, staysBounded } from "./lib/scaling.mjs";

const CAP = 300;
const KEY = /(?<![A-Za-z0-9#])(?:[A-Z][A-Z0-9]+-\d+)(?![A-Za-z0-9])/g;

const findCapped = (text) => [...text.slice(0, CAP).matchAll(KEY)].length;
const findUncapped = (text) => [...text.matchAll(KEY)].length;

function dropLocks(text) {
  let out = text;
  for (;;) {
    const next = out.replace(/\.lock$/iu, "");
    if (next === out) return out;
    out = next;
  }
}

const lockRun = (size) => `x${".lock".repeat(size)}`;

test("work on text cut to a fixed length stays bounded however long the input is", () => {
  assert.equal(staysBounded((size) => findCapped(`${"x".repeat(size)} ABC-1`), 50000), true);
});

test("the same search without the cut is rejected because its work grows with the input", () => {
  assert.equal(staysBounded((size) => findUncapped(`${"x".repeat(size)} ABC-1`), 50000), false);
});

test("stripping one suffix per pass is rejected when the text is not cut first", () => {
  const work = (size) => dropLocks(lockRun(size));
  const result = growth(work, 400);
  assert.equal(result.linear, false, JSON.stringify(result));
  assert.equal(result.grown.exceeded, true);
});

test("stripping one suffix per pass on text cut to a fixed length stays bounded", () => {
  assert.equal(staysBounded((size) => dropLocks(lockRun(size).slice(0, 4096)), 5000), true);
});

test("the meter leaves the string and pattern methods as it found them", () => {
  const before = [String.prototype.indexOf, String.prototype.replace, RegExp.prototype.exec, String.prototype[Symbol.iterator]];
  growth((size) => findCapped(lockRun(size)), 100);
  assert.deepEqual([String.prototype.indexOf, String.prototype.replace, RegExp.prototype.exec, String.prototype[Symbol.iterator]], before);
});

test("an error thrown by the measured work is not mistaken for a step budget stop", () => {
  assert.throws(() => growth(() => { throw new RangeError("boom"); }, 10), RangeError);
});
