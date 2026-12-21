import assert from "node:assert/strict";
import { test } from "node:test";
import { SESSION_TEXT_MAX, filterSessionText } from "../../plugins/calmer/skills/calmer/scripts/core/config/session-text.mjs";
import { findRefused } from "../../plugins/calmer/skills/calmer/scripts/core/text-classes.mjs";

const FAMILY = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}";
const ASTRAL_LETTER = "\u{1D4B3}";
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

test("a text with joined emoji is filtered to a text that no class check refuses, so its preview can be applied", () => {
  const filtered = filterSessionText(`hint ${FAMILY.repeat(70)}`);
  assert.deepEqual(findRefused(filtered), []);
  assert.equal(filtered.startsWith("hint \\ud83d\\udc68\\u200d\\ud83d\\udc69"), true);
});

test("a joiner between two letters is kept and a joiner that stands alone is shown as an escape", () => {
  assert.equal(filterSessionText("a\u200Db"), "a\u200Db");
  assert.equal(filterSessionText("a \u200D b"), "a \\u200d b");
});

test("a text of 300 characters outside the basic plane is cut so that the row limit of 200 units holds", () => {
  const filtered = filterSessionText(ASTRAL_LETTER.repeat(300));
  assert.equal(filtered.length, SESSION_TEXT_MAX);
  assert.equal(LONE_SURROGATE.test(filtered), false);
});

test("a character outside the basic plane that does not fit in the last unit is dropped whole", () => {
  const filtered = filterSessionText(`${"a".repeat(199)}${ASTRAL_LETTER}tail`);
  assert.equal(filtered, "a".repeat(199));
});
