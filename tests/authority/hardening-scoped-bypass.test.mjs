import assert from "node:assert/strict";
import { test } from "node:test";
import { ALL_CLIENTS, PERMISSIONS, SOLO, botPull, judge } from "./lib/hardening-kit.mjs";

const SHA = "abc1234def5678";
const IN_SCOPE = `gh pr merge 5 --match-head-commit ${SHA}`;
const ADMIN_FORMS = [
  `${IN_SCOPE} --admin`,
  `gh pr merge 5 --admin --match-head-commit ${SHA}`,
  `gh pr merge 5 --admin --squash --match-head-commit ${SHA}`,
  `${IN_SCOPE} --auto --admin`,
  "gh pr merge 5 --admin",
];
const REST_BYPASS_FORMS = [
  `gh api -X PUT repos/o/r/pulls/5/merge -f sha=${SHA} -F bypass_rules=true`,
  `gh api -X PUT repos/o/r/pulls/5/merge-async -f sha=${SHA} -F bypass_rules=true`,
  `gh api -X PUT repos/o/r/pulls/5/merge -f sha=${SHA}`,
];
const AUTO_FORMS = [`${IN_SCOPE} --auto`, `gh pr merge 5 --auto --squash --match-head-commit ${SHA}`, "gh pr merge 5 --auto", "gh api graphql -f query='mutation { enablePullRequestAutoMerge(input: {pullRequestId: \"x\"}) { clientMutationId } }'"];

const permissionsOf = (merge, autoMerge) => ({ ...PERMISSIONS, merge, auto_merge: autoMerge });
const onBot = (client, permissions) => ({ ...SOLO, permissions, scopeFacts: () => botPull(), client });
const decisions = async (calls, client, permissions) => Promise.all(calls.map(async (call) => [call, (await judge(call, onBot(client, permissions))).decision]));

test("C148: the scoped merge of a bot pull request is allowed only as one merge command that carries the judged sha", async () => {
  for (const client of ALL_CLIENTS) {
    const scoped = permissionsOf("scoped", "ask");
    assert.equal((await judge(IN_SCOPE, onBot(client, scoped))).decision, "allow", client.name);
    assert.equal((await judge(`gh pr merge 5 --match-head-commit ${SHA}ff`, onBot(client, scoped))).decision === "allow", false, client.name);
    assert.notEqual((await judge("gh pr merge 5", onBot(client, scoped))).decision, "allow", client.name);
  }
});

test("C148: --admin is never inside a scoped scope, whatever the other flags and whichever of the merge and auto-merge keys is scoped", async () => {
  for (const client of ALL_CLIENTS) {
    for (const permissions of [permissionsOf("scoped", "ask"), permissionsOf("scoped", "scoped"), permissionsOf("ask", "scoped")]) {
      for (const [call, decision] of await decisions(ADMIN_FORMS, client, permissions)) assert.notEqual(decision, "allow", `${client.name}: ${call}`);
    }
  }
});

test("C148: --auto is out of the scope of the merge key and the REST and GraphQL bypass forms are never allowed under a scoped merge", async () => {
  for (const client of ALL_CLIENTS) {
    for (const [call, decision] of await decisions(AUTO_FORMS, client, permissionsOf("scoped", "ask"))) assert.notEqual(decision, "allow", `${client.name}: ${call}`);
    for (const [call, decision] of await decisions(REST_BYPASS_FORMS, client, permissionsOf("scoped", "scoped"))) assert.notEqual(decision, "allow", `${client.name}: ${call}`);
  }
});
