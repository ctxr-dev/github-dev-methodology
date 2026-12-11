import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePullArgument } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/pull-ref.mjs";

const identity = { host: "github.com", owner: "o", repo: "r" };

test("a number, owner/repo#n and a pull request URL all give the same reference", () => {
  const want = { id: "github.com/o/r#7", host: "github.com", owner: "o", repo: "r", number: 7 };
  assert.deepEqual(parsePullArgument("7", identity), want);
  assert.deepEqual(parsePullArgument("o/r#7", identity), want);
  assert.deepEqual(parsePullArgument("https://GitHub.com/o/r/pull/7/", identity), want);
  assert.deepEqual(parsePullArgument("https://github.com/o/r/pull/7", undefined), want);
});

test("owner and repository are lower case in every form, so one pull request has one id", () => {
  const want = { id: "github.com/acme/shop#7", host: "github.com", owner: "acme", repo: "shop", number: 7 };
  assert.deepEqual(parsePullArgument("Acme/Shop#7", identity), want);
  assert.deepEqual(parsePullArgument("https://GitHub.com/ACME/Shop/pull/7", undefined), want);
});

test("hostile or incomplete input gives null and never a guessed reference", () => {
  for (const text of ["", "0", "#7", "o/r#0", "o/r", "7 && rm -rf /", "../r#7", "https://github.com/o/r/issues/7", undefined, null]) assert.equal(parsePullArgument(text, identity), null, String(text));
  assert.equal(parsePullArgument("7", undefined), null);
  assert.equal(parsePullArgument("7", { host: "github.com" }), null);
  assert.equal(parsePullArgument("o/r#7", undefined), null);
});
