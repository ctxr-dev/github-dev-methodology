import assert from "node:assert/strict";
import { test } from "node:test";
import { reasonSentences } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes.mjs";
import { approvedItems } from "../init/lib/copy-lint.mjs";

const approvedTexts = () => new Set([...approvedItems().values()].map((text) => text.trim()));

test("the approved copy is read, so the checks below judge something", () => {
  assert.ok(approvedTexts().size > 1000);
});

test("every reason sentence is an item of the approved copy, byte for byte", () => {
  const approved = approvedTexts();
  const sentences = Object.entries(reasonSentences());
  assert.ok(sentences.length >= 23);
  assert.deepEqual(sentences.filter(([, sentence]) => !approved.has(sentence)).map(([reason]) => reason), []);
});
