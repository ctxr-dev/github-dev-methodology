import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DYNAMIC_STAR, componentMatches, escapeLiteral, expandBraces, joinComponents, patternMatchesComponents, sameComponents, splitComponents, startsWithComponents,
} from "../../plugins/calmer/skills/calmer/scripts/core/authority/path-glob.mjs";

test("components split on slashes and drop empty parts", () => {
  assert.deepEqual(splitComponents("/Users//dev/.calmer/"), ["Users", "dev", ".calmer"]);
  assert.deepEqual(splitComponents("/"), []);
  assert.equal(joinComponents(["a", "b"]), "/a/b");
  assert.equal(joinComponents([]), "/");
});

test("prefix and equality compare whole components", () => {
  assert.equal(startsWithComponents(["a", "b", "c"], ["a", "b"]), true);
  assert.equal(startsWithComponents(["a", "bc"], ["a", "b"]), false);
  assert.equal(sameComponents(["a"], ["a"]), true);
  assert.equal(sameComponents(["a"], ["a", "b"]), false);
});

test("a star, a question mark and a bracket match inside one component", () => {
  assert.equal(componentMatches("st*", "state"), true);
  assert.equal(componentMatches("st?te", "state"), true);
  assert.equal(componentMatches("sta[a-z]e", "state"), true);
  assert.equal(componentMatches("sta[!t]e", "state"), false);
  assert.equal(componentMatches(".calm[e]r", ".calmer"), true);
  assert.equal(componentMatches("*", "a/b"), false);
});

test("a leading dot is matched only by a leading dot", () => {
  assert.equal(componentMatches("*", ".calmer"), false);
  assert.equal(componentMatches("?calmer", ".calmer"), false);
  assert.equal(componentMatches(".calm*", ".calmer"), true);
  assert.equal(componentMatches(".*", ".calmer"), true);
  assert.equal(componentMatches(`${DYNAMIC_STAR}`, ".calmer"), true);
});

test("an escaped wildcard is a literal character", () => {
  assert.equal(componentMatches(escapeLiteral("a*b"), "a*b"), true);
  assert.equal(componentMatches(escapeLiteral("a*b"), "axb"), false);
  assert.equal(componentMatches(escapeLiteral("[x]"), "[x]"), true);
});

test("a pattern of components matches a path of the same length", () => {
  assert.equal(patternMatchesComponents(["Users", "*", ".calmer"], ["Users", "dev", ".calmer"]), true);
  assert.equal(patternMatchesComponents(["Users", "*"], ["Users", "dev", ".calmer"]), false);
  assert.equal(patternMatchesComponents(["worktrees", "*", "*", "**"], ["worktrees", "h", "o"]), true);
  assert.equal(patternMatchesComponents(["worktrees", "*", "*", "**"], ["worktrees", "h", "o", "r", "f", "x"]), true);
  assert.equal(patternMatchesComponents(["worktrees", "*", "*", "**"], ["worktrees", "h"]), false);
});

test("braces expand into alternatives and nest", () => {
  assert.deepEqual(expandBraces("a{b,c}d"), ["abd", "acd"]);
  assert.deepEqual(expandBraces("{a,b{c,d}}"), ["a", "bc", "bd"]);
  assert.deepEqual(expandBraces("~/.calm{e,x}r"), ["~/.calmer", "~/.calmxr"]);
});

test("a brace group with no comma stays literal and a range becomes a wildcard", () => {
  assert.deepEqual(expandBraces("a{b}c"), ["a{b}c"]);
  assert.deepEqual(expandBraces("a{1..3}c"), [`a${DYNAMIC_STAR}c`]);
  assert.deepEqual(expandBraces("a\\{b,c}"), ["a\\{b,c}"]);
});

test("the number of alternatives is bounded and an expansion over it gives no list", () => {
  assert.equal(expandBraces("{a,b}".repeat(12)), null);
  assert.equal(expandBraces("{a,b}".repeat(8)).length, 256);
});
