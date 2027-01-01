import assert from "node:assert/strict";
import { test } from "node:test";
import { scrubPaths } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/path-scrub.mjs";

const SMALL = 8000;
const LARGE = 64000;
const SAMPLES = 5;
const ALLOWED_GROWTH = 4;

const SHAPES = Object.freeze({
  "drive path with spaces": (size) => `C:\\${"a b ".repeat(size / 4)}`,
  "drive marks only": (size) => "C:\\a b ".repeat(size / 7),
  "drive-relative marks only": (size) => "C:a b ".repeat(size / 6),
  "braced variables that never close": (size) => "${env:a ".repeat(size / 8),
  "encoded separators in one word": (size) => "%2F%252".repeat(size / 7),
  "drive quote that never closes": (size) => `'C:\\${"a'b".repeat(size / 3)}`,
  "drive quotes that never close": (size) => "'C:\\a'C:\\a".repeat(size / 10),
  "quote and relative mark": (size) => `"./${"a/ ".repeat(size / 3)}`,
  "network share marks": (size) => "\\\\a ".repeat(size / 4),
  "network share words": (size) => `\\\\${"a ".repeat(size / 2)}`,
  "slash marks and spaces": (size) => "/a ".repeat(size / 3),
  "relative dots": (size) => "../".repeat(size / 3),
  "relative names": (size) => "a/".repeat(size / 2),
  "variable marks": (size) => "$HOME/".repeat(size / 6),
  "percent variable marks": (size) => "%A%/ ".repeat(size / 5),
  "brackets in folder names": (size) => `/a/${"(b) [c] 'd' ".repeat(size / 12)}x`,
  "letters outside ASCII": (size) => `/${"é ".repeat(size / 2)}`,
  "separator after separator": (size) => `/${"//".repeat(size / 2)}x`,
  "home path and semicolons": (size) => `~/${"a; ".repeat(size / 3)}x`,
});

const timeOf = (text) => {
  const started = performance.now();
  scrubPaths(text);
  return performance.now() - started;
};

const fastest = (text, enough = 0) => {
  let best = Infinity;
  for (let sample = 0; sample < SAMPLES && best > enough; sample += 1) best = Math.min(best, timeOf(text));
  return best;
};

for (const [name, make] of Object.entries(SHAPES)) {
  test(`R5-OU-13: the path scrub takes time in step with the size on ${name}`, () => {
    const small = make(SMALL);
    let smallTotal = 0;
    for (let at = 0; at < LARGE / SMALL; at += 1) smallTotal += fastest(small);
    const budget = Math.max(smallTotal, 1) * ALLOWED_GROWTH;
    assert.ok(fastest(make(LARGE), budget) <= budget, `${name}: eight times the text took far more than eight times as long`);
  });
}
