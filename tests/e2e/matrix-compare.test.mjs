import assert from "node:assert/strict";
import { test } from "node:test";
import { flipped, mismatchOf } from "../../e2e/scenarios/lib/matrix-compare.mjs";
import { generatedMatrix } from "../../e2e/scenarios/lib/matrix-rows.mjs";

const matrix = generatedMatrix();
const CRASH = { decision: "error", reason: "the hook threw: boom" };
const nearMisses = matrix.rows.filter(({ part, id }) => part === "remote" && id.startsWith("remote near miss"));
const rowOf = (expect, call = "git status") => ({ id: "row", part: "B", client: "claude", call, world: {}, expect });

test("a crashed hook is a mismatch for a row of every kind of expectation", () => {
  const expectations = [
    { decision: "allow" },
    { decision: "deny", rule: "remote-refs" },
    { decision: "ask", stricterDenyOk: true },
    { decision: "allow", absent: "remote-refs" },
    { absent: "remote-refs" },
    { finds: "x" },
    {},
  ];
  for (const expect of expectations) {
    assert.match(mismatchOf(rowOf(expect), CRASH) ?? "", /hook crashed: the hook threw: boom/, JSON.stringify(expect));
  }
});

test("a crashed hook is a mismatch for a call that prints no rule", () => {
  assert.match(mismatchOf(rowOf({ decision: "deny" }, "calmer lock --apply"), CRASH) ?? "", /hook crashed/);
});

test("the flipped row of a crashed hook still names the crash", () => {
  assert.match(mismatchOf(flipped(rowOf({ decision: "allow" })), CRASH) ?? "", /hook crashed/);
});

test("every near miss of a remote ref runs on every client and expects the decision allow beside the absence of its rule", () => {
  assert.equal(nearMisses.length, matrix.clients.length * matrix.parts.remote.nearMisses.length);
  assert.ok(nearMisses.length > 0);
  for (const row of nearMisses) assert.deepEqual(row.expect, { decision: "allow", absent: "remote-refs" }, row.id);
});

test("a near miss that answers allow matches, and one that answers ask or deny, with or without the rule, does not", () => {
  const [row] = nearMisses;
  assert.equal(mismatchOf(row, { decision: "allow", reason: "" }), null);
  assert.match(mismatchOf(row, { decision: "deny", reason: "other-rule: x" }) ?? "", /decision deny \(other-rule\), expected allow/);
  assert.match(mismatchOf(row, { decision: "ask", reason: "remote-refs: x" }) ?? "", /decision ask \(remote-refs\), expected allow; remote-refs fired/);
});

test("no row of the matrix names an absent rule without the decision that it expects", () => {
  const bare = matrix.rows.filter(({ expect }) => expect.absent !== undefined && expect.decision === undefined).map(({ id }) => id);
  assert.deepEqual(bare, []);
});

test("the flipped row of a near miss expects a deny by the rule that must be absent", () => {
  const [row] = nearMisses;
  assert.deepEqual(flipped(row).expect, { decision: "deny", rule: "remote-refs", stricterDenyOk: false });
  assert.equal(mismatchOf(flipped(row), { decision: "deny", reason: "remote-refs: x" }), null);
  assert.match(mismatchOf(flipped(row), { decision: "allow", reason: "" }) ?? "", /decision allow, expected deny/);
});
