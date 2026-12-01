import assert from "node:assert/strict";
import { test } from "node:test";
import { REASON_MAX as CONTRACT_MAX } from "../../plugins/calmer/skills/calmer/scripts/core/launcher-contract.mjs";
import { REASON_MAX, TERMINAL_LINE, ask, askReason, deny, denyReason } from "../../plugins/calmer/skills/calmer/scripts/core/authority/reasons.mjs";
import { rows as askRows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-ask.mjs";
import { rows as denyRows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-deny.mjs";
import { ASK_ACTIONS, ASK_SENTENCES, DENY_SENTENCES } from "../../plugins/calmer/skills/calmer/scripts/core/authority/sentences.mjs";

test("the deny frame is the rule id, the slot sentence and the fixed terminal line", () => {
  assert.equal(TERMINAL_LINE, "If you really want it, run the same command yourself in a terminal.");
  assert.equal(denyReason("empty-commit"), `empty-commit: ${DENY_SENTENCES["empty-commit"]} ${TERMINAL_LINE}`);
});

test("the ask frame is the rule id and the question, with no terminal line", () => {
  assert.equal(askReason("remote-refs"), `remote-refs: ${ASK_SENTENCES["remote-refs"]}`);
  assert.ok(!askReason("remote-refs").includes(TERMINAL_LINE));
});

test("a deny result is final on every client and an ask result names its closed action label", () => {
  assert.deepEqual(deny("empty-commit"), { decision: "deny", rule: "empty-commit", reason: denyReason("empty-commit"), mapped: true });
  assert.deepEqual(ask("remote-refs"), { decision: "ask", rule: "remote-refs", reason: askReason("remote-refs"), action: ASK_ACTIONS["remote-refs"] });
  assert.equal(deny("deny-canary", { bare: true }).bare, true);
  assert.equal(deny("deny-canary", { bare: false }).mapped, true);
});

test("a rule with no slot sentence is an error and a deny rule is not an ask rule", () => {
  assert.throws(() => deny("no-such-rule"), /no slot sentence/);
  assert.throws(() => ask("no-such-rule"), /no slot sentence/);
  assert.throws(() => ask("force-push"), /no slot sentence/);
  assert.throws(() => deny("remote-refs"), /no slot sentence/);
});

test("every row has a slot sentence in its own table and every sentence has a row", () => {
  assert.deepEqual(denyRows.map((row) => row.id).sort(), Object.keys(DENY_SENTENCES).sort());
  assert.deepEqual(askRows.map((row) => row.id).sort(), Object.keys(ASK_SENTENCES).sort());
  assert.deepEqual(Object.keys(ASK_ACTIONS).sort(), Object.keys(ASK_SENTENCES).sort());
  for (const id of denyRows.map((row) => row.id)) assert.ok(!(id in ASK_SENTENCES), id);
});

test("every framed reason fits the cap and holds no slot for a command, a path or a branch", () => {
  const reasons = [...Object.keys(DENY_SENTENCES).map(denyReason), ...Object.keys(ASK_SENTENCES).map(askReason)];
  for (const reason of reasons) {
    assert.ok(reason.length <= REASON_MAX, `${reason.length}: ${reason}`);
    assert.ok(!/<command>|<path>|<branch>|<token>/.test(reason), reason);
  }
});

test("the Codex form of an ask, built from its action label, fits the cap too", () => {
  for (const rule of Object.keys(ASK_ACTIONS)) {
    const codex = `Calmer: ${ask(rule).action} needs your yes. Codex cannot show a question here. Run the same command yourself in a terminal`;
    assert.ok(codex.length <= REASON_MAX, `${rule}: ${codex.length}`);
  }
});

test("the reason cap is the one of the launcher contract", () => {
  assert.equal(REASON_MAX, CONTRACT_MAX);
  assert.equal(REASON_MAX, 400);
});
