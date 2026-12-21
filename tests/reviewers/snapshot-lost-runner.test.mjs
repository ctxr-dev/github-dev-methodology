import assert from "node:assert/strict";
import { test } from "node:test";
import { computeOutcomes } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes.mjs";
import { budgetSpent, effectiveCaps } from "../../plugins/calmer/skills/calmer/scripts/core/outcomes/rounds.mjs";
import { createGithubProvider } from "../../plugins/calmer/skills/calmer/scripts/providers/github/adapter.mjs";
import { IDENTITY, SHA, fullPullRequestOf, stubTransport } from "../change-host/transport-stub.mjs";

const REF = { id: "github.com/acme/widgets#7", number: 7 };
const RED_HEADS = ["1".repeat(40), "2".repeat(40)];
const LOST = "The runner lost communication with the server";
const run = (conclusion, summary) => ({ __typename: "CheckRun", name: "lint", status: "COMPLETED", conclusion, summary, isRequired: true, checkSuite: { workflowRun: { databaseId: 101, runAttempt: 1 } } });
const rollupOf = (node) => ({ state: "FAILURE", contexts: { pageInfo: { hasNextPage: false }, nodes: [node] } });
const redHead = (oid) => ({ commit: { oid, statusCheckRollup: rollupOf(run("FAILURE", "tests failed")) } });

function hostOf(node) {
  const pull = fullPullRequestOf({
    reviewDecision: null, reviews: { nodes: [] }, reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [] }, reviewRequests: { nodes: [] }, mergeQueueEntry: null,
    recent: { nodes: RED_HEADS.map(redHead) }, head: { nodes: [{ commit: { oid: SHA, statusCheckRollup: rollupOf(node) } }] },
  });
  const transport = stubTransport({ graphql: [
    [/query Snapshot/, { repository: { viewerPermission: "WRITE", pullRequest: pull } }],
    [/statusCheckRollup/, { repository: { pullRequest: { commits: { nodes: [{ commit: { statusCheckRollup: rollupOf(node) } }] } } } }],
  ] });
  return { transport, host: createGithubProvider({ identity: IDENTITY, transport }).changeHost };
}

async function read(node) {
  const { transport, host } = hostOf(node);
  const snapshot = await host.snapshot(REF);
  const counted = computeOutcomes({ snapshot, reviewers: {}, policy: {}, now: Date.parse(snapshot.headPushedAt) + 60000 });
  const spent = budgetSpent({ snapshot, counted, caps: effectiveCaps({ round_cap: { ci: 2 } }), reviewers: {} });
  return { snapshot, transport, spent, row: snapshot.checks.find((check) => check.name === "lint") };
}

test("R6-OU-4: a failed check whose summary says the runner was lost has the class infra in the snapshot and does not spend the CI cap", async () => {
  const { row, spent } = await read(run("FAILURE", LOST));
  assert.equal(row.failureClass, "infra");
  assert.equal(spent, null);
});

test("R6-OU-4: a failed check with a test summary keeps the class test and spends the CI cap on two red heads", async () => {
  const { row, spent } = await read(run("FAILURE", "2 tests failed"));
  assert.equal(row.failureClass, "test");
  assert.equal(spent, "round_cap_ci");
});

test("R6-OU-4: the snapshot asks GitHub for the summary of a check run", async () => {
  const { transport } = await read(run("FAILURE", LOST));
  const asked = transport.calls.filter((call) => call.kind === "graphql").map((call) => String(call.args[0]));
  assert.equal(asked.some((query) => /query Snapshot/.test(query) && /conclusion[^}]*\bsummary\b/.test(query)), true);
});

test("R6-OU-4: the snapshot and checks() give the same class to the same run", async () => {
  for (const [conclusion, summary] of [["FAILURE", LOST], ["FAILURE", "2 tests failed"], ["FAILURE", ""], ["TIMED_OUT", ""], ["CANCELLED", ""], ["SUCCESS", ""]]) {
    const node = run(conclusion, summary);
    const { host } = hostOf(node);
    const fromSnapshot = (await host.snapshot(REF)).checks.find((check) => check.name === "lint").failureClass;
    const fromChecks = (await host.checks(REF)).find((check) => check.name === "lint").failureClass;
    assert.equal(fromSnapshot, fromChecks, `${conclusion} ${summary}`);
  }
});
