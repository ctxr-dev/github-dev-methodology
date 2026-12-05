import assert from "node:assert/strict";
import { test } from "node:test";
import { CHANGE_HOST_METHODS, CHANGE_HOST_TOOLS } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { createChangeHost } from "../../plugins/calmer/skills/calmer/scripts/providers/github/change-host.mjs";
import { CHANGE_HOST_SIGNATURES, createFakeProvider } from "../helpers/fake-provider.mjs";
import { IDENTITY, stubTransport } from "../change-host/transport-stub.mjs";

const REF = { id: "github.com/o/r#7", host: "github.com", owner: "o", repo: "r", number: 7 };
const WANTED = { userLogins: ["dana"], botLogins: [], teamSlugs: [] };

test("every change host member has a signature and no signature is left over", () => {
  assert.deepEqual(Object.keys(CHANGE_HOST_SIGNATURES).sort(), [...CHANGE_HOST_METHODS, ...CHANGE_HOST_TOOLS].sort());
});

test("the argument counts of the signatures bracket the real GitHub change host", () => {
  const real = createChangeHost({ transport: {}, identity: { host: "github.com", owner: "o", repo: "r" } });
  for (const [name, { min, max }] of Object.entries(CHANGE_HOST_SIGNATURES)) {
    assert.ok(min <= real[name].length && real[name].length <= max, `${name}: real host declares ${real[name].length}, signature allows ${min} to ${max}`);
  }
});

test("a call in the shape of the port is answered", async () => {
  const { changeHost } = createFakeProvider({ snapshots: { [REF.id]: { id: REF.id } } });
  assert.deepEqual(await changeHost.reply(REF, "T1", "Done"), { posted: true, id: "fake-comment-on-T1", url: "https://fake.example/fake/comment/T1" });
  assert.deepEqual(await changeHost.resolveThread(REF, "T1"), { resolved: true });
  assert.deepEqual(await changeHost.rerunChecks(REF, [101]), { rerun: true, runs: [101] });
  assert.deepEqual(await changeHost.checks(REF), []);
  assert.deepEqual(await changeHost.requestReviews(REF, WANTED), { requested: ["dana"], unavailable: false });
  assert.equal(await changeHost.refUrl({ kind: "pr", number: 7 }), "https://fake.example/fake/pr/7");
  assert.deepEqual(await changeHost.snapshot(REF), { id: REF.id });
  assert.deepEqual(await changeHost.merge(REF), { accepted: true, status: 200 });
  assert.deepEqual(await changeHost.queue(REF), { state: "open", enabled: false, entry: null });
  assert.deepEqual(await changeHost.readText("c1"), []);
});

test("a call in a shape the port does not have is refused and not recorded", async () => {
  const provider = createFakeProvider();
  const { changeHost } = provider;
  const wrong = {
    reply: [[{ threadId: "T1", body: "Done" }], [REF, "T1"], [REF, "", "Done"], [REF, "T1", 5]],
    resolveThread: [[{ threadId: "B1" }], [REF], [REF, 3]],
    rerunChecks: [[{ runId: 101 }], [REF, 101], [REF, []], [REF, ["x"]]],
    checks: [[{ sha: "abc" }], [], [{}]],
    requestReviews: [[REF, ["dana"]], [REF, { userLogins: "dana" }], [["dana"]]],
    refUrl: [[{ kind: "pull", number: 7 }], [], ["pr"]],
    snapshot: [[], [{}]],
    queue: [[]],
  };
  for (const [name, lists] of Object.entries(wrong)) {
    for (const args of lists) await assert.rejects(async () => changeHost[name](...args), /the fake provider/, `${name}(${JSON.stringify(args)})`);
  }
  assert.deepEqual(provider.calls, []);
});

const GITHUB_REF = { id: "github.com/acme/widgets#7", host: "github.com", owner: "acme", repo: "widgets", number: 7, nodeId: "PR_1" };
const QUEUE_NODE = { repository: { pullRequest: { state: "OPEN", isInMergeQueue: true, isMergeQueueEnabled: true, mergeQueueEntry: { state: "QUEUED", position: 2, estimatedTimeToMerge: 300 } } } };
const ANSWERS = {
  rest: [[/^PUT /, {}], [/^POST /, {}]],
  graphql: [
    [/requestReviewsByLogin/, {}],
    [/Reply/, { addPullRequestReviewThreadReply: { comment: { id: "C1", url: "https://x/c1" } } }],
    [/isInMergeQueue/, QUEUE_NODE],
  ],
};
const CALLS = {
  merge: [{ sha: "0123456789abcdef0123456789abcdef01234567", method: "squash" }],
  requestReviews: [{ userLogins: ["alice"], botLogins: ["review-bot"], teamSlugs: [] }],
  reply: ["T1", "fixed"],
  rerunChecks: [[77]],
  queue: [],
};
const keysOf = (value) => (value === null || typeof value !== "object" ? typeof value : Object.keys(value).sort().join(","));

for (const [name, rest] of Object.entries(CALLS)) {
  test(`the fake provider answers ${name} with the keys the real GitHub host answers it with`, async () => {
    const real = createChangeHost({ transport: stubTransport(ANSWERS), identity: IDENTITY });
    const { changeHost } = createFakeProvider();
    const args = [GITHUB_REF, ...rest];
    assert.equal(keysOf(await changeHost[name](...args)), keysOf(await real[name](...args)));
  });
}

test("the fake provider answers requestReviews with the list of names it asked for, as the real host does", async () => {
  const { changeHost } = createFakeProvider();
  const answer = await changeHost.requestReviews(GITHUB_REF, { userLogins: ["alice"], botLogins: ["review-bot"], teamSlugs: ["acme/web"] });
  assert.deepEqual(answer, { requested: ["alice", "review-bot", "acme/web"], unavailable: false });
});

test("the fake provider answers rerunChecks with the runs it was given and readText with a list of groups", async () => {
  const { changeHost } = createFakeProvider({ texts: { [GITHUB_REF.id]: [{ source: "pull request comments on x", comments: [] }] } });
  assert.deepEqual(await changeHost.rerunChecks(GITHUB_REF, [77, 78]), { rerun: true, runs: [77, 78] });
  assert.deepEqual(await changeHost.readText(GITHUB_REF), [{ source: "pull request comments on x", comments: [] }]);
  assert.deepEqual(await createFakeProvider().changeHost.readText(GITHUB_REF), []);
});
