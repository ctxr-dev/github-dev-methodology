import assert from "node:assert/strict";
import { test } from "node:test";
import { refProblem } from "../../plugins/calmer/skills/calmer/scripts/core/naming/refname.mjs";
import { checkRefName } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/names.mjs";

const NAMES = [
  "", "ok", "ok/name", "fix/123-null", "feature/a.b", "head", "HEAD/x",
  "HEAD", "@", "a@{b", "-b", "--help", "a..b", "a b", "a~b", "a^b", "a:b", "a?b", "a*b", "a[b", "a\\b",
  "/a", "a/", "a//b", ".a", "a/.b", "a.", "a.lock", "a/b.lock", "a.lock/b", "a/b.lock/c",
];

test("the work command and the naming engine give one verdict on every branch name", () => {
  for (const name of NAMES) {
    assert.equal(checkRefName(name) === null, refProblem(name) === null, JSON.stringify(name));
  }
});

test("a refused branch name is quoted back with the reason", () => {
  assert.match(checkRefName("a.lock/b"), /"a\.lock\/b" is not a valid branch name: .*\.lock/u);
  assert.match(checkRefName("HEAD"), /"HEAD" is not a valid branch name: HEAD is not a branch name/u);
  assert.match(checkRefName("-b"), /starts with a dash/u);
  assert.equal(checkRefName("ok/name"), null);
});
