import assert from "node:assert/strict";
import test from "node:test";
import { growth, growsLinearly } from "./lib/scaling.mjs";

const MARKER_START = /^\s*(?:plan|lease|claim)\s*[=:]/i;

function strip(text, remember) {
  let kept = "";
  let at = 0;
  let close = -2;
  for (;;) {
    const open = text.indexOf("<!--", at);
    if (open < 0) return kept + text.slice(at);
    if (!remember || (close !== -1 && close < open + 4)) close = text.indexOf("-->", open + 4);
    const end = close < 0 ? text.length : close + 3;
    kept += text.slice(at, open);
    const marker = MARKER_START.test(text.slice(open + 4, end));
    at = marker ? end : open + 4;
    kept += marker ? "" : "<!--";
  }
}

const stripMemoized = (text) => strip(text, true);
const stripRescanning = (text) => strip(text, false);

const trailingMarkWide = (line) => line.replace(/[ \t]+#+[ \t]*$/, "");
const trailingMarkBounded = (line) => line.slice(0, 264).replace(/[ \t]+#+[ \t]*$/, "");

function sliceFromEveryPosition(text) {
  let total = 0;
  for (let at = 0; at < text.length; at += 1) total += text.slice(at).trim().length;
  return total;
}

const comments = (size) => "<!--".repeat(size);

test("a linear scan with a remembered search is accepted at its first and its grown size", () => {
  const result = growth((size) => stripMemoized(comments(size)), 5000);
  assert.equal(result.linear, true, JSON.stringify(result));
  assert.ok(result.grown.steps > result.base.steps);
});

test("a scan that repeats its search from every position is rejected though its small run is cheap", () => {
  const result = growth((size) => stripRescanning(comments(size)), 500);
  assert.equal(result.linear, false, JSON.stringify(result));
  assert.equal(result.grown.exceeded, true);
});

test("work that copies the rest of the text at every position is stopped by its step budget", () => {
  const result = growth((size) => sliceFromEveryPosition("a".repeat(size)), 400);
  assert.equal(result.linear, false);
  assert.equal(result.grown.exceeded, true);
});

test("a pattern run over the whole of an unbounded line is rejected while the same pattern on a bounded slice is accepted", () => {
  assert.equal(growsLinearly((size) => trailingMarkWide("a ".repeat(size)), 10000), false);
  assert.equal(growsLinearly((size) => trailingMarkBounded("a ".repeat(size)), 10000), true);
});

test("the meter counts work and leaves the string and pattern methods as it found them", () => {
  const before = [String.prototype.indexOf, String.prototype.split, RegExp.prototype.exec, String.prototype[Symbol.iterator]];
  growth((size) => stripMemoized(comments(size)), 100);
  const after = [String.prototype.indexOf, String.prototype.split, RegExp.prototype.exec, String.prototype[Symbol.iterator]];
  assert.deepEqual(after, before);
  assert.equal(stripMemoized("a <!-- plan=x --> b"), "a  b");
});

test("an error thrown by the measured work is not mistaken for a step budget stop", () => {
  assert.throws(() => growth(() => { throw new RangeError("boom"); }, 10), RangeError);
});
