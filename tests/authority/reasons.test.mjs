import assert from "node:assert/strict";
import { test } from "node:test";
import { REASON_MAX as CONTRACT_MAX } from "../../plugins/calmer/skills/calmer/scripts/core/launcher-contract.mjs";
import { REASON_MAX, TERMINAL_LINE, ask, askReason, deny, denyReason } from "../../plugins/calmer/skills/calmer/scripts/core/authority/reasons.mjs";

test("the deny frame is the rule id, the sentence and the fixed terminal line", () => {
  assert.equal(TERMINAL_LINE, "If you really want it, run the same command yourself in a terminal.");
  assert.equal(denyReason("force-push", "It is blocked."), "force-push: It is blocked. If you really want it, run the same command yourself in a terminal.");
});

test("the ask frame is the rule id and the question, with no terminal line", () => {
  assert.equal(askReason("launch-environment", "Set a variable? Continue?"), "launch-environment: Set a variable? Continue?");
});

test("deny and ask build the row result with the framed reason", () => {
  assert.deepEqual(deny("a-rule", "Sentence."), { decision: "deny", rule: "a-rule", reason: `a-rule: Sentence. ${TERMINAL_LINE}` });
  assert.deepEqual(ask("a-rule", "Question?"), { decision: "ask", rule: "a-rule", reason: "a-rule: Question?" });
  assert.deepEqual(deny("a-rule", "Sentence.", { bare: true }).bare, true);
});

test("the reason cap is the one of the launcher contract", () => {
  assert.equal(REASON_MAX, CONTRACT_MAX);
  assert.equal(REASON_MAX, 400);
});
