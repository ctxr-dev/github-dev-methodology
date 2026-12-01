import assert from "node:assert/strict";
import { test } from "node:test";
import { renderReason, reasonSentences } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes.mjs";
import { REVIEW_REASONS } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";

const JARGON = ["lease", "sha", "head", "verdict", "snapshot", "provider", "outcome", "round", "ruleset", "token", "digest", "preview"];

test("every reason has one plain sentence and no sentence is spare", () => {
  const sentences = reasonSentences();
  assert.deepEqual(REVIEW_REASONS.filter((reason) => typeof sentences[reason] !== "string" || sentences[reason] === ""), []);
  assert.deepEqual(Object.keys(sentences).filter((reason) => !REVIEW_REASONS.includes(reason)), []);
});

test("a sentence is one sentence, ends with a full stop and carries no jargon", () => {
  for (const [reason, sentence] of Object.entries(reasonSentences())) {
    assert.match(sentence, /^[A-Z{][^.!?]*\.$/, reason);
    const words = sentence.toLowerCase().match(/[a-z]+/g);
    assert.deepEqual(words.filter((word) => JARGON.includes(word)), [], reason);
  }
});

test("the placeholders are filled and an unknown reason has no sentence", () => {
  assert.equal(renderReason("review_pending", { who: "Dana", time: "09:14" }), "Waiting for Dana since 09:14.");
  assert.equal(renderReason("review_skipped", { who: "Copilot" }), "Copilot did not answer in 15 minutes, so work carries on without it.");
  assert.equal(renderReason("queued", { position: 2 }), "In the merge queue, position 2.");
  assert.equal(renderReason("made_up"), null);
  assert.equal(renderReason("review_pending"), "Waiting for {who} since {time}.");
});
