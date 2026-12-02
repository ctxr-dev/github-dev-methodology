import assert from "node:assert/strict";
import test from "node:test";
import { globMatches } from "../../plugins/calmer/skills/calmer/scripts/core/size/measure.mjs";
import { growth, growsLinearly, measure } from "./glob-steps.mjs";

const oneLongSegment = (size) => ({ pattern: "*a*a*a*a*a*a*a*b", segments: ["a".repeat(2 * size)] });
const manySegments = (size) => ({ pattern: "**/**/**/**/**/**/y", segments: [...Array(size).fill("a"), "x"] });

function endsWithByScanning(pattern, path) {
  const [text] = path.split("/");
  let found = false;
  for (let from = 0; from < text.length; from += 1) {
    let end = from;
    while (end < text.length && text[end] === "a") end += 1;
    if (end === text.length && text[end - 1] === "b") found = true;
  }
  return found;
}

function everyStarSplit(pattern, path) {
  const [text] = path.split("/");
  const stars = pattern.split("*").length - 1;
  const settle = (at, left) => {
    if (left === 0) return text[at] === "b";
    for (let next = at; next < text.length; next += 1) if (settle(next + 1, left - 1)) return true;
    return false;
  };
  return settle(0, stars - 1);
}

test("the real matcher is linear on both hostile shapes and a step is one read of the text", () => {
  assert.equal(growsLinearly(oneLongSegment, 1000), true);
  assert.equal(growsLinearly(manySegments, 60), true);
  const small = measure(oneLongSegment, 10);
  const large = measure(oneLongSegment, 40);
  assert.ok(small.steps > 0 && large.steps > small.steps);
  assert.equal(globMatches("*a*b", { split: () => ["aab"] }), true);
});

test("a matcher that rescans the text from every position is rejected though its small run is cheap", () => {
  const result = growth(oneLongSegment, 500, endsWithByScanning);
  assert.equal(result.linear, false, JSON.stringify(result));
  assert.ok(result.grown.steps > 5 * result.base.steps || result.grown.exceeded);
});

test("a matcher that tries every split at every star is stopped by its step budget", () => {
  const result = growth(oneLongSegment, 200, everyStarSplit);
  assert.equal(result.linear, false);
  assert.equal(result.grown.exceeded, true);
});

test("an error thrown by the matcher is not mistaken for a step budget stop", () => {
  const failing = () => {
    throw new RangeError("boom");
  };
  assert.throws(() => growth(oneLongSegment, 10, failing), RangeError);
});
