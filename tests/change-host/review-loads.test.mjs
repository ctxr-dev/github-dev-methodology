import assert from "node:assert/strict";
import { test } from "node:test";
import { checkSnapshot } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { waitingOf } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/waiting.mjs";
import { MAX_LOAD_READS, createChangeHost } from "../../plugins/calmer/skills/calmer/scripts/providers/github/change-host.mjs";
import { IDENTITY, SHA, stubTransport } from "./transport-stub.mjs";

const REF = { id: "github.com/acme/widgets#7", number: 7 };

const pullRequest = {
  id: "PR_1", isDraft: false, headRefOid: SHA, reviewDecision: null, mergeStateStatus: "CLEAN", updatedAt: "2026-12-01T11:00:00Z", authorAssociation: "OWNER",
  author: { __typename: "User", login: "octo", id: "U1" }, assignees: { nodes: [] }, files: { pageInfo: { hasNextPage: false }, nodes: [{ path: "a.mjs" }] },
  reviewRequests: { nodes: [] }, reviews: { nodes: [] }, reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [] }, timelineItems: { nodes: [] },
  head: { nodes: [{ commit: { oid: SHA, statusCheckRollup: null } }] }, recent: { nodes: [] }, mergeQueueEntry: null, baseRef: null,
};

const snapshotAnswer = [/query Snapshot/, { repository: { viewerPermission: "WRITE", pullRequest } }];
const countsOf = (table) => [/query ReviewLoad/, (_query, variables) => {
  const login = /review-requested:(\S+)/.exec(variables.search)[1];
  if (table[login] instanceof Error) throw table[login];
  return { search: { issueCount: table[login] ?? 0 } };
}];

const hostOver = (answers) => {
  const transport = stubTransport(answers);
  return { transport, host: createChangeHost({ transport, identity: IDENTITY }) };
};
const loadCalls = (transport) => transport.calls.filter((call) => /query ReviewLoad/.test(call.subject));

test("a snapshot asked for loads carries the open review requests of each login under the lowercase login", async () => {
  const { transport, host } = hostOver({ graphql: [snapshotAnswer, countsOf({ Alice: 3, bob: 0 })] });
  const snapshot = await host.snapshot(REF, { loads: ["Alice", "bob"] });
  assert.deepEqual(snapshot.review.loads, { alice: 3, bob: 0 });
  assert.deepEqual(checkSnapshot(snapshot), []);
  assert.deepEqual(loadCalls(transport).map((call) => call.args[1].search).sort(), ["is:pr is:open review-requested:Alice repo:acme/widgets", "is:pr is:open review-requested:bob repo:acme/widgets"]);
  assert.equal(waitingOf({ kind: "human", name: "alice", who: "Alice" }, snapshot.review, { perPersonCap: 3 }) !== null, true);
  assert.equal(waitingOf({ kind: "human", name: "bob", who: "bob" }, snapshot.review, { perPersonCap: 3 }), null);
});

test("a snapshot asked for nothing makes no search and holds no loads", async () => {
  const { transport, host } = hostOver({ graphql: [snapshotAnswer] });
  for (const options of [undefined, {}, { loads: [] }]) assert.equal("loads" in (await host.snapshot(REF, options)).review, false);
  assert.equal(loadCalls(transport).length, 0);
});

test("a search that fails leaves its login out and the snapshot still comes back; no answer at all leaves no loads key", async () => {
  const some = hostOver({ graphql: [snapshotAnswer, countsOf({ alice: new Error("rate limited"), bob: 2 })] });
  assert.deepEqual((await some.host.snapshot(REF, { loads: ["alice", "bob"] })).review.loads, { bob: 2 });
  const none = hostOver({ graphql: [snapshotAnswer, countsOf({ alice: new Error("down") })] });
  const snapshot = await none.host.snapshot(REF, { loads: ["alice"] });
  assert.equal("loads" in snapshot.review, false);
  assert.deepEqual(checkSnapshot(snapshot), []);
});

test("a bad count is not a load", async () => {
  const { host } = hostOver({ graphql: [snapshotAnswer, [/query ReviewLoad/, { search: { issueCount: "many" } }]] });
  assert.equal("loads" in (await host.snapshot(REF, { loads: ["alice"] })).review, false);
});

test("searches are capped, repeated logins cost one read and a login that could carry a search qualifier or a bot suffix costs none", async () => {
  const many = Array.from({ length: MAX_LOAD_READS + 5 }, (_, at) => `user${at}`);
  const { transport, host } = hostOver({ graphql: [snapshotAnswer, countsOf({})] });
  const snapshot = await host.snapshot(REF, { loads: [...many, "USER0", "a repo:other/x", "dependabot[bot]", "", 7, null, "-bad", "x".repeat(40)] });
  assert.equal(loadCalls(transport).length, MAX_LOAD_READS);
  assert.deepEqual(Object.keys(snapshot.review.loads), many.slice(0, MAX_LOAD_READS));
});

test("the loads stay when the pull facts and the stack are asked for in the same call", async () => {
  const { host } = hostOver({
    graphql: [snapshotAnswer, countsOf({ alice: 1 }), [/title body baseRefName/, { repository: { pullRequest: { title: "t", body: "", baseRefName: "main", labels: { nodes: [] }, files: { pageInfo: { hasNextPage: false }, nodes: [] }, commits: { pageInfo: { hasNextPage: false }, nodes: [] } } } }]],
  });
  const snapshot = await host.snapshot(REF, { pull: true, loads: ["alice"] });
  assert.deepEqual([snapshot.review.loads, snapshot.pull.title], [{ alice: 1 }, "t"]);
});
