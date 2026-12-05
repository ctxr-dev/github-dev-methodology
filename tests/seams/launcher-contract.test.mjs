import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ANSWER_KEYS, CLEARED_VARIABLES, DECISIONS, DENY_FORMS, END_TOKEN, LAUNCHER_EXIT, LAUNCHER_TABLE, PROTOCOL_TOKENS, REASON_MAX,
  assertFixedTexts, overlongTexts,
} from "../../plugins/calmer/skills/calmer/scripts/core/launcher-contract.mjs";

test("the launcher exit codes are 0, 2 with the calmer line and 70, and every other code is broken", () => {
  assert.deepEqual({ ...LAUNCHER_EXIT }, { decided: 0, denyExit2: 2, broken: 70 });
  assert.deepEqual(LAUNCHER_TABLE.map((row) => row.code), ["0", "2", "70", "any other"]);
  assert.match(LAUNCHER_TABLE.at(-1).meaning, /broken/);
});

test("the protocol tokens are END, the keys d r k and the values allow deny ask doctor", () => {
  assert.equal(END_TOKEN, "END");
  assert.deepEqual({ ...ANSWER_KEYS }, { decision: "d", reason: "r", kind: "k" });
  assert.deepEqual({ ...DECISIONS }, { allow: "allow", deny: "deny", ask: "ask" });
  assert.deepEqual({ ...DENY_FORMS }, { exit2: "exit2", json: "json", none: "none" });
  const tokens = PROTOCOL_TOKENS.map((row) => row.code);
  for (const token of ["END", "d", "r", "k", "allow", "deny", "ask", "doctor"]) assert.ok(tokens.includes(token), token);
});

test("REASON_MAX is 400 and the cleared variables are the five launch variables", () => {
  assert.equal(REASON_MAX, 400);
  assert.deepEqual([...CLEARED_VARIABLES], ["NODE_OPTIONS", "NODE_PATH", "NODE_EXTRA_CA_CERTS", "LD_PRELOAD", "DYLD_INSERT_LIBRARIES"]);
});

test("a fixed text longer than REASON_MAX fails and names the text", () => {
  const texts = { "rule.short": "fine", "rule.long": "x".repeat(REASON_MAX + 1), "rule.exact": "y".repeat(REASON_MAX) };
  assert.deepEqual(overlongTexts(texts), ["rule.long"]);
  assert.throws(() => assertFixedTexts(texts), /rule\.long/);
  assert.doesNotThrow(() => assertFixedTexts({ ok: "short" }));
});

test("the contract tables are frozen", () => {
  assert.ok(Object.isFrozen(LAUNCHER_EXIT));
  assert.ok(Object.isFrozen(LAUNCHER_TABLE));
  assert.ok(Object.isFrozen(CLEARED_VARIABLES));
  assert.throws(() => {
    "use strict";
    LAUNCHER_EXIT.broken = 1;
  }, TypeError);
});
