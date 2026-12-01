import assert from "node:assert/strict";
import { test } from "node:test";
import { TERMINAL_LINE } from "../../plugins/calmer/skills/calmer/scripts/core/authority/reasons.mjs";
import { ASK_ACTIONS, ASK_SENTENCES, DENY_SENTENCES } from "../../plugins/calmer/skills/calmer/scripts/core/authority/sentences.mjs";

const ALL = [...Object.entries(DENY_SENTENCES), ...Object.entries(ASK_SENTENCES)];

test("the tables are frozen and name no rule twice", () => {
  assert.ok(Object.isFrozen(DENY_SENTENCES) && Object.isFrozen(ASK_SENTENCES) && Object.isFrozen(ASK_ACTIONS));
  const denied = new Set(Object.keys(DENY_SENTENCES));
  for (const rule of Object.keys(ASK_SENTENCES)) assert.ok(!denied.has(rule), rule);
  assert.equal(Object.keys(DENY_SENTENCES).length, 12);
  assert.equal(Object.keys(ASK_SENTENCES).length, 9);
  assert.equal(Object.keys(ASK_ACTIONS).length, 9);
});

test("a slot sentence is one trimmed line of plain words with no slot for the call", () => {
  for (const [rule, sentence] of ALL) {
    assert.equal(sentence, sentence.trim(), rule);
    assert.ok(!/\n|  /.test(sentence), rule);
    assert.ok(sentence.length > 40, rule);
    assert.ok(!/<command>|<path>|<branch>|<token>|<link|<author/.test(sentence), rule);
  }
});

test("a deny sentence leaves the terminal line to the frame and an ask sentence has none", () => {
  for (const [rule, sentence] of ALL) assert.ok(!sentence.includes(TERMINAL_LINE) && !sentence.includes("yourself in a terminal."), rule);
});

test("a deny sentence that names a command of Calmer names only its own", () => {
  const named = Object.entries(DENY_SENTENCES).filter(([, sentence]) => /calmer [a-z]/.test(sentence));
  assert.deepEqual(named.map(([rule]) => rule).sort(), ["calmer-word", "deny-canary", "secrets-allow"]);
  assert.match(DENY_SENTENCES["secrets-allow"], /calmer secrets allow <id>/);
});

test("an action label is a lower case phrase that reads after Calmer: and before needs your yes", () => {
  const seen = new Set();
  for (const [rule, label] of Object.entries(ASK_ACTIONS)) {
    assert.match(label, /^[a-z][A-Za-z ,'-]+[a-z]$/, rule);
    assert.ok(label.length <= 80, rule);
    assert.ok(!seen.has(label), `${rule} repeats a label`);
    seen.add(label);
  }
});

test("a question that opens with its action says exactly the label", () => {
  for (const rule of ["policy-files", "client-lifecycle", "nested-client", "remote-refs", "worktree-removal"]) {
    const question = ASK_SENTENCES[rule].split("?")[0];
    assert.equal(question.charAt(0).toLowerCase() + question.slice(1), ASK_ACTIONS[rule], rule);
  }
});
