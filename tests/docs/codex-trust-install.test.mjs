import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const PARAGRAPH = "Codex runs a hook only after you trust it. When a hook is not trusted, the interactive CLI prints a warning at startup that tells you to open /hooks, and `codex exec` prints none.";
const OLD_CLAIM = /does not say so when a hook is not trusted/;

const pageText = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

function assertSaysWhatCodexPrints(path) {
  const text = pageText(path);
  assert.ok(text.includes(PARAGRAPH), `${path} lacks the paragraph on a hook that is not trusted`);
  assert.doesNotMatch(text, OLD_CLAIM);
}

test("README.md: the Codex install paragraph says what Codex prints about a hook that is not trusted", () => {
  assertSaysWhatCodexPrints("README.md");
});

test("docs/install/codex.md: the Codex install paragraph says what Codex prints about a hook that is not trusted", () => {
  assertSaysWhatCodexPrints("docs/install/codex.md");
});
