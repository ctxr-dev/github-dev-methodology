import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBundle } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/bundle.mjs";

const OPTIONS = Object.freeze({ who: { home: "/Users/dana", user: "dana" }, hide: ["acme"] });
const SMALL = 8000;
const LARGE = 64000;
const SAMPLES = 2;
const ALLOWED_GROWTH = 4;

const SHAPES = Object.freeze({
  "one word": (size) => "a".repeat(size),
  "quote that never closes": (size) => `'/${"a/".repeat(size / 2)}`,
  "double quote and home path": (size) => `"~/${"a/ ".repeat(size / 3)}`,
  "back quote and path": (size) => `\`/${"a/".repeat(size / 2)}`,
  "quote and home mark": (size) => `'~${"a/".repeat(size / 2)}`,
  "home path and spaces": (size) => `~/${" ".repeat(size)}x`,
  "home path and line numbers": (size) => `~/a${":1".repeat(size / 2)}x`,
  "home path and tabs": (size) => `~/a${" \t".repeat(size / 2)}x`,
  "path with spaces": (size) => `/a/${"b ".repeat(size / 2)}`,
  "many words in a path": (size) => `/a/b${" c".repeat(size / 2)}:`,
  "hidden name run": (size) => "acme-".repeat(size / 5),
});

const timeOf = (text) => {
  const started = performance.now();
  buildBundle({ failing: { command: text, output: text } }, OPTIONS);
  return performance.now() - started;
};

const fastest = (text, enough = 0) => {
  let best = Infinity;
  for (let sample = 0; sample < SAMPLES && best > enough; sample += 1) best = Math.min(best, timeOf(text));
  return best;
};

for (const [name, make] of Object.entries(SHAPES)) {
  test(`the bundle scrub takes time in step with the size on ${name}`, () => {
    const small = make(SMALL);
    let smallTotal = 0;
    for (let at = 0; at < LARGE / SMALL; at += 1) smallTotal += fastest(small);
    const budget = Math.max(smallTotal, 1) * ALLOWED_GROWTH;
    assert.ok(fastest(make(LARGE), budget) <= budget, `${name}: eight times the text took far more than eight times as long`);
  });
}

test("a quoted path, a home path with a line number and a home path in a sentence are still one marker each", () => {
  const scrub = (text) => buildBundle({ failing: { command: text, output: "" } }, OPTIONS).failing.command;
  assert.equal(scrub("open '/opt/x y/z.js' now"), "open '<path>' now");
  assert.equal(scrub("(at ~/work/a b/c.js:12:3)"), "(at <path>:12:3)");
  assert.equal(scrub("see ~/work/a (b) c"), "see <path> (b) c");
  assert.equal(scrub("'/x' and '~/y'"), "'/x' and '<path>'");
});
