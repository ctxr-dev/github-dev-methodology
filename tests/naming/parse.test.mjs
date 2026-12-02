import assert from "node:assert/strict";
import { test } from "node:test";
import { NamingError } from "../../plugins/calmer/skills/calmer/scripts/core/naming/errors.mjs";
import { findKey } from "../../plugins/calmer/skills/calmer/scripts/core/naming/parse.mjs";
import { failure } from "./lib/names.mjs";
import { staysBounded } from "./lib/scaling.mjs";

test("one key is a hint and no key is none", () => {
  assert.deepEqual(findKey("ABC-1-fix"), { state: "one", key: "ABC-1", keys: ["ABC-1"], hint: true, source: "branch name" });
  assert.deepEqual(findKey("cleanup"), { state: "none", keys: [] });
  assert.equal(findKey("feat/ABC-123-handle-empty-password").key, "ABC-123");
  assert.equal(findKey("fix/123-null").key, "123");
});

test("two different keys in one name are ambiguous and the same key twice is one", () => {
  const two = findKey("ABC-1-and-ABC-2-fix");
  assert.equal(two.state, "ambiguous");
  assert.deepEqual(two.keys, ["ABC-1", "ABC-2"]);
  assert.match(two.message, /ABC-1 and ABC-2/);
  assert.equal(findKey("ABC-1-then-abc-1x-ABC-1").state, "one");
  assert.equal(findKey("ABC-1-ABC-1").state, "one");
});

test("the finder uses the key pattern and nothing else", () => {
  assert.equal(findKey("proj-42-x", "[a-z]+-\\d+").key, "PROJ-42");
  assert.equal(findKey("proj-42-x", "[A-Z]+-\\d+").state, "none");
  assert.equal(findKey("feat/x-9", "[A-Z]{2,}-\\d+").state, "none");
});

test("a pattern that is not valid, too long or likely to hang is an error", () => {
  for (const pattern of ["[", "(a+)+", "(\\d+)*", "([a-z]+){2,}", "", "a".repeat(201), 5, undefined === 1]) {
    const error = failure(() => findKey("ABC-1", pattern));
    assert.ok(error instanceof NamingError, String(pattern));
    assert.equal(error.code, "bad-key-pattern", String(pattern));
  }
});

test("only the start of a very long name is read and the search does the same work however long the name is", { timeout: 120_000 }, () => {
  assert.equal(findKey(`${"x".repeat(1000000)} ABC-1`).state, "none");
  assert.ok(staysBounded((size) => findKey(`${"x".repeat(size)} ABC-1`), 250000));
  assert.equal(findKey("xyz", "a*").state, "none");
});
