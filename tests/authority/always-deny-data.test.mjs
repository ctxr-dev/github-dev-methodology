import assert from "node:assert/strict";
import { test } from "node:test";
import { decide } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { contextOf, withPermissions } from "./lib/decide-kit.mjs";
import { ANSWERS, decisionsOf, rowsOf } from "./lib/guard-rows.mjs";

const alwaysDeny = (form) => rowsOf(form, "always-deny");
const judgeWith = (text, patterns, answer = "ask", extra = {}) => decide(text, contextOf({ patterns, permissions: withPermissions(answer), ...extra }));
const graphqlRow = (name) => ({ id: `gql-${name}`, form: "graphql", name, class: "always-deny" });
const mutation = (name) => `gh api graphql -f query='mutation { ${name}(input: {}) { clientMutationId } }'`;

test("the always-deny rows of every form are a real set, so the parity checks cannot pass over nothing", () => {
  assert.ok(alwaysDeny("graphql").length >= 10);
  assert.ok(alwaysDeny("rest").length >= 5);
  assert.ok(alwaysDeny("gh").length >= 1);
});

test("every always-deny row of every form is denied under every authority value", async () => {
  for (const form of ["gh", "graphql", "rest"]) {
    const seen = await decisionsOf(alwaysDeny(form));
    assert.equal(seen.length, alwaysDeny(form).length * ANSWERS.length);
    for (const { id, answer, result } of seen) assert.equal(result.decision, "deny", `${id} under ${answer}: ${JSON.stringify(result)}`);
  }
});

test("a graphql row that the data names always-deny is denied, and a similar name the data does not list is only asked", async () => {
  const patterns = [graphqlRow("approveFoo")];
  for (const answer of ANSWERS) {
    const named = await judgeWith(mutation("approveFoo"), patterns, answer);
    assert.equal(named.decision, "deny", answer);
    assert.equal(named.rule, "always-deny");
    assert.equal((await judgeWith(mutation("approveBar"), patterns, answer)).decision, "ask");
  }
});

test("a rest row that the data names always-deny is denied for its method and route only", async () => {
  const patterns = [{ id: "rest-foo", form: "rest", method: "DELETE", route: "/repos/{owner}/{repo}/foo/{foo_id}", class: "always-deny" }];
  assert.equal((await judgeWith("gh api -X DELETE repos/o/r/foo/7", patterns)).decision, "deny");
  assert.equal((await judgeWith("gh api repos/o/r/foo/7", patterns)).decision, "allow");
  assert.notEqual((await judgeWith("gh api -X PATCH repos/o/r/foo/7", patterns)).rule, "always-deny");
});

test("a row of another class with the same name is not denied by the always-deny row", async () => {
  const patterns = [{ id: "gql-approveFoo", form: "graphql", name: "approveFoo", class: "other", reason: "a write outside pull requests" }];
  const result = await judgeWith(mutation("approveFoo"), patterns);
  assert.notEqual(result.decision, "deny");
});

test("the denial reads the same on Codex and on Claude: a deny stays a deny", async () => {
  const patterns = [graphqlRow("approveFoo")];
  for (const client of ["claude", "codex"]) assert.equal((await judgeWith(mutation("approveFoo"), patterns, "ask", { client })).decision, "deny", client);
});
