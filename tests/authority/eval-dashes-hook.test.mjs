import assert from "node:assert/strict";
import { test } from "node:test";
import { LOCK, PUSH, mismatches } from "./lib/wrapper-hook-kit.mjs";

const EVAL_AFTER_DASHES = {
  "eval after two dashes, one quoted word": [`eval -- '${PUSH}'`, LOCK],
  "eval after two dashes, separate words": [`eval -- ${PUSH}`, LOCK],
  "builtin eval after two dashes": [`builtin eval -- ${PUSH}`, LOCK],
  "command eval after two dashes": [`command eval -- ${PUSH}`, LOCK],
  "eval after two dashes inside sudo": [`sudo eval -- ${PUSH}`, LOCK],
  "eval after two dashes, a read-only command": ["eval -- 'git status'", null],
  "eval after two dashes, no command": ["eval --", null],
  "eval whose text starts with a second pair of dashes is no push": [`eval -- -- ${PUSH}`, null],
  "eval without dashes": [`eval '${PUSH}'`, LOCK],
};

test("R4-AU-1: eval after two dashes runs its text, so the text is judged on Claude, Codex and OMP with every lock never", async (t) => {
  assert.deepEqual(await mismatches(t, EVAL_AFTER_DASHES), []);
});
