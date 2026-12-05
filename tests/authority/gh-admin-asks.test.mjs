import assert from "node:assert/strict";
import { test } from "node:test";
import { decide } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { guardPatterns } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/index.mjs";
import { contextOf, withPermissions } from "./lib/decide-kit.mjs";

const ANSWERS = ["scoped", "ask", "never"];
const rowsOf = (form) => guardPatterns().filter((row) => row.form === form && row.class === "admin");
const optionsOf = (row) => (row.when ?? []).map((entry) => `--${entry.optionAny[0]}`).join(" ");
const ghCommand = (row) => `gh ${row.path} o/r ${optionsOf(row)}`.trim();
const graphqlCommand = (row) => `gh api graphql -f query='mutation { ${row.name}(input: {}) { clientMutationId } }'`;
const restCommand = (row) => `gh api -X ${row.method} ${row.route.replace(/\{[^}]+\}/g, "1")}`;
const judge = (text, answer, extra = {}) => decide(text, contextOf({ patterns: guardPatterns(), permissions: withPermissions(answer), ...extra }));

async function decisionsOf(rows, commandOf) {
  const seen = [];
  for (const answer of ANSWERS) for (const row of rows) seen.push({ id: row.id, answer, result: await judge(commandOf(row), answer) });
  return seen;
}

test("the gh forms of class admin are a real set, so the checks below cannot pass over nothing", () => {
  const paths = rowsOf("gh").map((row) => row.path);
  assert.ok(paths.length >= 10, `only ${paths.length} gh admin rows`);
  for (const path of ["repo delete", "repo edit", "repo archive", "repo rename", "repo deploy-key add", "secret set", "variable set"]) assert.ok(paths.includes(path), path);
});

test("every gh admin row asks under every authority value, and it reads no setting to do so", async () => {
  const seen = await decisionsOf(rowsOf("gh"), ghCommand);
  assert.equal(seen.length, rowsOf("gh").length * ANSWERS.length);
  for (const { id, answer, result } of seen) {
    assert.equal(result.decision, "ask", `${id} under ${answer}: ${JSON.stringify(result)}`);
    assert.equal(result.rule, "ask-gh-admin", `${id} under ${answer}`);
  }
});

test("the named probe commands of the review are no longer allowed", async () => {
  const commands = ["gh repo delete o/r --yes", "gh repo edit --visibility public", "gh repo archive o/r --yes", "gh repo rename x", "gh repo deploy-key add key.pub", "gh repo deploy-key delete 5", "gh secret set X", "gh secret delete X", "gh variable set X", "gh variable delete X", "gh repo unarchive o/r"];
  for (const answer of ANSWERS) for (const text of commands) assert.equal((await judge(text, answer)).decision, "ask", `${text} under ${answer}`);
});

test("every graphql and rest admin row is asked or denied under every authority value, never allowed", async () => {
  for (const [form, commandOf] of [["graphql", graphqlCommand], ["rest", restCommand]]) {
    const rows = rowsOf(form);
    assert.ok(rows.length > 0, form);
    for (const { id, answer, result } of await decisionsOf(rows, commandOf)) assert.ok(["ask", "deny"].includes(result.decision), `${id} under ${answer}: ${JSON.stringify(result)}`);
  }
});

test("under Codex the admin ask becomes a denial that says the owner has to run it", async () => {
  const result = await judge("gh repo delete o/r --yes", "ask", { client: "codex" });
  assert.equal(result.decision, "deny");
  assert.equal(result.rule, "ask-gh-admin");
  assert.match(result.reason, /ask-gh-admin/);
});

test("reads and unrelated gh commands stay allowed, so the admin row does not over-match", async () => {
  for (const text of ["gh repo view o/r", "gh repo clone o/r", "gh secret list", "gh variable list", "gh repo list o", "gh pr list", "gh issue view 3"]) {
    assert.equal((await judge(text, "ask")).decision, "allow", text);
  }
});

test("an admin command inside a wrapper is still asked", async () => {
  assert.equal((await judge(`bash -c "gh repo delete o/r --yes"`, "ask")).decision, "ask");
  assert.equal((await judge("echo go && gh secret set X", "ask")).decision, "ask");
});
