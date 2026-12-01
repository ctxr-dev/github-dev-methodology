import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checkSnapshot } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { createChangeHost, snapshotTables, targetOf } from "../../plugins/calmer/skills/calmer/scripts/providers/github/change-host.mjs";
import { REPO } from "../tools/classify-operations.mjs";
import { IDENTITY, SHA, stubTransport } from "./transport-stub.mjs";

const REVIEWERS_REF = { id: "github.com/acme/widgets#7", host: "github.com", owner: "acme", repo: "widgets", number: 7 };
const OUTCOMES_REF = { id: "github.com/acme/widgets#7", repo: "github.com/acme/widgets", number: 7 };
const TARGET = { id: "github.com/acme/widgets#7", host: "github.com", owner: "acme", repo: "widgets", number: 7 };

const pullRequest = {
  id: "PR_1", isDraft: false, headRefOid: SHA, reviewDecision: null, mergeStateStatus: "CLEAN", updatedAt: "2026-12-01T11:00:00Z", authorAssociation: "OWNER",
  author: { __typename: "User", login: "octo", id: "U1" }, assignees: { nodes: [] }, files: { pageInfo: { hasNextPage: false }, nodes: [{ path: "a.mjs" }] },
  reviewRequests: { nodes: [] }, reviews: { nodes: [] }, reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [] }, timelineItems: { nodes: [] },
  head: { nodes: [{ commit: { oid: SHA, statusCheckRollup: null } }] }, recent: { nodes: [] }, mergeQueueEntry: null, baseRef: null,
};

const pullFacts = {
  title: "feat: add x", body: "Body", baseRefName: "main", labels: { nodes: [{ name: "ai" }] },
  files: { pageInfo: { hasNextPage: false }, nodes: [{ path: "a.mjs", additions: 10, deletions: 2 }] },
  commits: { pageInfo: { hasNextPage: true }, nodes: [{ commit: { oid: SHA, message: "feat: add x\n\nBody" } }] },
};

const stackData = { stackEntry: { position: 1 }, stack: { number: 3, size: 1, baseRefName: "main", entries: { pageInfo: { hasNextPage: false }, nodes: [{ position: 1, pullRequest: { number: 7, title: "feat: x", state: "OPEN", isDraft: false, headRefName: "x" } }] } } };

const hostOver = (answers) => {
  const transport = stubTransport(answers);
  return { transport, host: createChangeHost({ transport, identity: IDENTITY }) };
};

test("a reference reads the same from the reviewers shape, the outcomes shape, a bare number and a pull request of another repository", () => {
  assert.deepEqual(targetOf(REVIEWERS_REF, IDENTITY), TARGET);
  assert.deepEqual(targetOf(OUTCOMES_REF, IDENTITY), TARGET);
  assert.deepEqual(targetOf(7, IDENTITY), TARGET);
  assert.deepEqual(targetOf({ number: 7 }, IDENTITY), TARGET);
  assert.deepEqual(targetOf({ id: "GitHub.com/other/lib#9", number: 9 }, IDENTITY), { id: "github.com/other/lib#9", host: "github.com", owner: "other", repo: "lib", number: 9 });
});

test("a hostile or malformed reference throws before any call", () => {
  for (const bad of [{ number: 0 }, { number: 1.5 }, { number: "7x" }, {}, null, { number: 7, owner: "../x", repo: "y" }, { number: 7, owner: "a", repo: "b c" }, { id: "github.com/a/b/c#7", number: 7 }, { id: "evil.example/a/b#7", number: 7 }, { number: 7, host: "evil.example", owner: "a", repo: "b" }]) {
    assert.throws(() => targetOf(bad, IDENTITY), TypeError, JSON.stringify(bad));
  }
});

test("the tables the snapshot reads hold every word of the reviewers fixture with the same meaning", () => {
  const fixture = JSON.parse(readFileSync(join(REPO, "tests/fixtures/reviewers/mapping.json"), "utf8"));
  const mine = snapshotTables();
  assert.deepEqual(Object.keys(mine).sort(), Object.keys(fixture).sort());
  for (const [table, expected] of Object.entries(fixture)) {
    if (Array.isArray(expected)) assert.deepEqual(mine[table], expected, table);
    else for (const [word, meaning] of Object.entries(expected)) assert.deepEqual(mine[table][word], meaning, `${table}.${word}`);
  }
});

test("a stale check is never green and an unknown word is not in any table", () => {
  assert.equal(snapshotTables().checkResult.STALE, "failure");
  assert.equal(snapshotTables().checkResult.SOMETHING_NEW, undefined);
});

test("snapshot reads the pull request through the reviewers module and satisfies the neutral shape", async () => {
  const { transport, host } = hostOver({ graphql: [[/query Snapshot/, { repository: { viewerPermission: "WRITE", pullRequest } }]] });
  const snapshot = await host.snapshot(OUTCOMES_REF);
  assert.deepEqual(checkSnapshot(snapshot), []);
  assert.equal(snapshot.id, "github.com/acme/widgets#7");
  assert.equal(snapshot.review.nodeId, "PR_1");
  assert.equal(transport.calls.length, 1);
  assert.deepEqual(transport.calls[0].args[1], { owner: "acme", name: "widgets", number: 7 });
});

test("snapshot adds the pull facts and the stack only when asked, each in one more read", async () => {
  const { transport, host } = hostOver({
    graphql: [[/query Snapshot/, { repository: { viewerPermission: "WRITE", pullRequest } }], [/title body baseRefName/, { repository: { pullRequest: pullFacts } }], [/stackEntry/, { repository: { pullRequest: stackData } }]],
  });
  const plain = await host.snapshot(REVIEWERS_REF);
  assert.equal("pull" in plain || "stack" in plain, false);
  const both = await host.snapshot(REVIEWERS_REF, { pull: true, stack: true });
  assert.deepEqual(both.pull, { title: "feat: add x", body: "Body", base: "main", labels: ["ai"], files: [{ path: "a.mjs", additions: 10, deletions: 2 }], filesComplete: true, commits: [{ sha: SHA, message: "feat: add x\n\nBody" }], commitsComplete: false });
  assert.deepEqual([both.stack.stack.number, both.stack.entry.position], [3, 1]);
  assert.equal(transport.calls.length, 4);
  assert.deepEqual(checkSnapshot(both), []);
});

test("requestReviews sends ready first, then one request with union, to the node id of the reference", async () => {
  const { transport, host } = hostOver({ graphql: [[/markPullRequestReadyForReview/, {}], [/requestReviewsByLogin/, {}]] });
  const wanted = { userLogins: ["alice"], botLogins: ["copilot-pull-request-reviewer"], teamSlugs: [], ready: true };
  const answer = await host.requestReviews({ ...REVIEWERS_REF, nodeId: "PR_1" }, wanted);
  assert.deepEqual(answer, { requested: ["alice", "copilot-pull-request-reviewer"], unavailable: false });
  assert.match(transport.calls[0].subject, /markPullRequestReadyForReview/);
  assert.deepEqual(transport.calls[0].args[1], { input: { pullRequestId: "PR_1" } });
  assert.deepEqual(transport.calls[1].args[1], { input: { pullRequestId: "PR_1", userLogins: ["alice"], botLogins: ["copilot-pull-request-reviewer"], teamSlugs: [], union: true } });
});

test("requestReviews reads the node id once when the reference has none, and refuses when the host has none", async () => {
  const found = hostOver({ graphql: [[/pullRequest\(number: \$number\)\{id\}/, { repository: { pullRequest: { id: "PR_9" } } }], [/requestReviewsByLogin/, {}]] });
  await found.host.requestReviews(OUTCOMES_REF, { userLogins: ["alice"] });
  assert.deepEqual(found.transport.calls[1].args[1].input.pullRequestId, "PR_9");
  const lost = hostOver({ graphql: [[/pullRequest\(number: \$number\)\{id\}/, { repository: { pullRequest: null } }]] });
  await assert.rejects(lost.host.requestReviews(OUTCOMES_REF, { userLogins: ["alice"] }), TypeError);
  assert.equal(lost.transport.calls.length, 1);
});

test("reply and resolveThread take the reference first and the thread second, and refuse bad input before a call", async () => {
  const { transport, host } = hostOver({
    graphql: [[/Reply/, { addPullRequestReviewThreadReply: { comment: { id: "C1", url: "https://x/c1" } } }], [/ResolveReviewThread/, { resolveReviewThread: { thread: { id: "T1", isResolved: true } } }]],
  });
  assert.deepEqual(await host.reply(REVIEWERS_REF, "T1", "fixed in abc"), { posted: true, id: "C1", url: "https://x/c1" });
  assert.deepEqual(transport.calls[0].args[1], { input: { pullRequestReviewThreadId: "T1", body: "fixed in abc" } });
  assert.deepEqual(await host.resolveThread(REVIEWERS_REF, "T1"), { resolved: true });
  const before = transport.calls.length;
  await assert.rejects(host.reply(REVIEWERS_REF, "T1", "  "), TypeError);
  await assert.rejects(host.reply(REVIEWERS_REF, "", "x"), TypeError);
  await assert.rejects(host.resolveThread(REVIEWERS_REF, undefined), TypeError);
  assert.equal(transport.calls.length, before);
});

test("a resolve that GitHub did not apply is an error and a host failure reaches the caller", async () => {
  const stuck = hostOver({ graphql: [[/ResolveReviewThread/, { resolveReviewThread: { thread: { id: "T1", isResolved: false } } }]] });
  await assert.rejects(stuck.host.resolveThread(REVIEWERS_REF, "T1"), /did not resolve/);
  const failing = createChangeHost({ transport: { graphql: async () => { throw new Error("boom"); }, rest: async () => { throw new Error("down"); } }, identity: IDENTITY });
  await assert.rejects(failing.reply(REVIEWERS_REF, "T1", "x"), /boom/);
  await assert.rejects(failing.rerunChecks(REVIEWERS_REF, [1]), /down/);
});

test("rerunChecks takes a list of run ids, sends each once and refuses a bad list before any call", async () => {
  const { transport, host } = hostOver({ rest: [[/^POST /, {}]] });
  assert.deepEqual(await host.rerunChecks(REVIEWERS_REF, [77, "77", 78]), { rerun: true, runs: [77, 78] });
  assert.deepEqual(transport.calls.map((call) => call.subject), ["POST repos/acme/widgets/actions/runs/77/rerun-failed-jobs", "POST repos/acme/widgets/actions/runs/78/rerun-failed-jobs"]);
  const before = transport.calls.length;
  for (const bad of [[], 77, "77", [0], [-1], ["77/../x"], [1.5], [""], [null], [77, "x"]]) await assert.rejects(host.rerunChecks(REVIEWERS_REF, bad), TypeError, JSON.stringify(bad));
  assert.equal(transport.calls.length, before);
});

const rollup = (nodes, hasNextPage = false) => ({ repository: { pullRequest: { commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { pageInfo: { hasNextPage }, nodes } } } }] } } } });

test("checks returns one row per check with the workflow run id to rerun, or null when the check is not a workflow run", async () => {
  const nodes = [
    { __typename: "CheckRun", name: "build", status: "COMPLETED", conclusion: "FAILURE", summary: "The runner lost communication with the server", isRequired: true, checkSuite: { workflowRun: { databaseId: 501, runAttempt: 1 } } },
    { __typename: "CheckRun", name: "lint", status: "IN_PROGRESS", conclusion: null, summary: null, isRequired: false, checkSuite: { workflowRun: null } },
    { __typename: "StatusContext", context: "ci/legacy", state: "SUCCESS", isRequired: false },
  ];
  const { host } = hostOver({ graphql: [[/statusCheckRollup/, rollup(nodes)]] });
  assert.deepEqual(await host.checks(REVIEWERS_REF), [
    { id: "501", runId: 501, name: "build", required: true, state: "completed", result: "failure", attempt: 1, failureClass: "infra" },
    { id: null, runId: null, name: "lint", required: false, state: "running", result: null, attempt: null, failureClass: null },
    { id: null, runId: null, name: "ci/legacy", required: false, state: "completed", result: "success", attempt: null, failureClass: null },
  ]);
});

test("checks is empty without a rollup and fails loudly when the list is cut", async () => {
  const none = hostOver({ graphql: [[/statusCheckRollup/, { repository: { pullRequest: { commits: { nodes: [{ commit: { statusCheckRollup: null } }] } } } }]] });
  assert.deepEqual(await none.host.checks(REVIEWERS_REF), []);
  const cut = hostOver({ graphql: [[/statusCheckRollup/, rollup([], true)]] });
  await assert.rejects(cut.host.checks(REVIEWERS_REF), /more checks/);
  const gone = hostOver({ graphql: [[/statusCheckRollup/, { repository: { pullRequest: null } }]] });
  await assert.rejects(gone.host.checks(REVIEWERS_REF), /was not found/);
});

test("C148: merge and queue reach the head-bound merge and the queue read through the same reference rules", async () => {
  const { transport, host } = hostOver({
    rest: [[/^PUT /, {}]],
    graphql: [[/isInMergeQueue/, { repository: { pullRequest: { state: "OPEN", isInMergeQueue: true, isMergeQueueEnabled: true, mergeQueueEntry: { state: "QUEUED", position: 2, estimatedTimeToMerge: 300 } } } }]],
  });
  await host.merge(OUTCOMES_REF, { sha: SHA, method: "squash" });
  assert.equal(transport.calls[0].subject, "PUT repos/acme/widgets/pulls/7/merge-async");
  assert.deepEqual(transport.calls[0].args[2], { body: { sha: SHA, merge_method: "squash" } });
  assert.deepEqual(await host.queue(OUTCOMES_REF), { state: "enqueued", enabled: true, entry: { state: "queued", position: 2, estimatedSeconds: 300 } });
});
