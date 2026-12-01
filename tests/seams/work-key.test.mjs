import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_KEY_PATTERN, canonicalKey, keyFromBranch, leaseIdentity, parseKey,
} from "../../plugins/calmer/skills/calmer/scripts/core/work-key.mjs";

test("four key forms are accepted with the default pattern", () => {
  assert.equal(DEFAULT_KEY_PATTERN, "[A-Z][A-Z0-9]+-\\d+|#?\\d+");
  for (const input of ["ABC-123", "PROJ2-9", "#42", "42"]) assert.notEqual(parseKey(input), null, input);
  for (const input of ["", "abc", "A-1", "ABC-", "12ab", "ABC 123"]) assert.equal(parseKey(input), null, input);
});

test("the canonical form strips the hash, upper-cases letter keys and keeps numbers", () => {
  assert.equal(canonicalKey("#42"), "42");
  assert.equal(canonicalKey("42"), "42");
  assert.equal(canonicalKey("proj2-9"), "PROJ2-9");
  assert.equal(parseKey("#42").kind, "number");
  assert.equal(parseKey("proj2-9").kind, "key");
});

test("two spellings of one key give one lease identity per repository", () => {
  const a = leaseIdentity("github.com/o/r", "#42");
  const b = leaseIdentity("github.com/o/r", "42");
  assert.deepEqual(a, b);
  assert.notEqual(leaseIdentity("github.com/o/other", "42").id, a.id);
});

test("a key found in a branch name is a labelled hint that follows the pattern", () => {
  assert.deepEqual(keyFromBranch("feature/PROJ2-9-fix-login"), { key: "PROJ2-9", kind: "key", source: "branch name", hint: true });
  assert.equal(keyFromBranch("main"), null);
  assert.equal(keyFromBranch("release-candidate"), null);
  assert.equal(keyFromBranch("fix/123-null").key, "123");
  assert.equal(keyFromBranch("fix/ACME_77-thing", "ACME_\\d+").key, "ACME_77");
});

test("a custom pattern replaces the default for input and for branches", () => {
  assert.equal(parseKey("WEB-5", "WEB-\\d+").key, "WEB-5");
  assert.equal(parseKey("ABC-123", "WEB-\\d+"), null);
});
