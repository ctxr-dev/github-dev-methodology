import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCommits } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/commit-checks.mjs";
import { NOREPLY, contribution } from "./lib/checks-world.mjs";

const failuresOf = (result) => result.commits.map((commit) => commit.failures);

function verdictOf(t, trailer) {
  const c = contribution(t);
  c.commit({ message: `fix: x\n\n${trailer}` });
  return failuresOf(checkCommits(c.check({ requireAssistedBy: false })));
}

test("R5-OU-14: a Co-authored-by address that is not a full mail address with a dotted domain is refused, whatever its shape", (t) => {
  const refused = [
    "Co-authored-by: Bob <bob>, Pat <noreply@anthropic.com>",
    "Co-authored-by: Bob <bob@colleague>",
    "Co-authored-by: Bob <bob@colleague.c>",
    "Co-authored-by: Bob <bob@colleague.中国>",
    "Co-authored-by: Bob <bob@[10.1.2.3]>",
    "Co-authored-by: Bob <bob@10.1.2.3>",
    "Co-authored-by: bob@colleague <noreply@anthropic.com>",
    "Co-authored-by: Claude <noreply@anthropic.com>, Bob <bob@colleague>",
    "Co-authored-by: Bob <bob@colleague>, Claude <noreply@anthropic.com>",
    `Co-authored-by: Bob <@colleague>, Pat <${NOREPLY}>`,
  ];
  for (const trailer of refused) assert.deepEqual(verdictOf(t, trailer), [["trailer"]], trailer);
});

test("R5-OU-14: an Assisted-by value that carries an address without a dotted domain is refused and a Vertex model version is not", (t) => {
  assert.deepEqual(verdictOf(t, "Assisted-by: claude:opus bob@colleague"), [["trailer"]]);
  assert.deepEqual(verdictOf(t, "Assisted-by: claude:opus <bob@colleague>"), [["trailer"]]);
  assert.deepEqual(verdictOf(t, "Assisted-by: claude:claude-opus-4@20250514"), [[]]);
});

test("R5-OU-14: the two allowed Co-authored-by addresses still pass", (t) => {
  assert.deepEqual(verdictOf(t, "Co-authored-by: Claude <noreply@anthropic.com>"), [[]]);
  assert.deepEqual(verdictOf(t, `Co-authored-by: Pat <${NOREPLY}>`), [[]]);
});
