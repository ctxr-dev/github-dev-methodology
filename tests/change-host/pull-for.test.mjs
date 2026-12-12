import assert from "node:assert/strict";
import { test } from "node:test";
import { capabilityOf, checkProvider } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { mergedEvidence } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/evidence.mjs";
import { createGithubProvider } from "../../plugins/calmer/skills/calmer/scripts/providers/github/adapter.mjs";
import { createChangeHost } from "../../plugins/calmer/skills/calmer/scripts/providers/github/change-host.mjs";
import { IDENTITY, OTHER_SHA, SHA, stubTransport } from "./transport-stub.mjs";

const node = (number, change = {}) => ({
  number, url: `https://github.com/acme/widgets/pull/${number}`, title: `pull ${number}`, state: "OPEN", headRefOid: SHA, isInMergeQueue: false,
  mergeQueueEntry: null, isCrossRepository: false, author: { login: "octo" }, ...change,
});
const answer = (...nodes) => [/pullRequests\(headRefName/, { repository: { pullRequests: { nodes } } }];
const hostOver = (...answers) => {
  const transport = stubTransport({ graphql: answers });
  return { transport, host: createChangeHost({ transport, identity: IDENTITY }) };
};

test("pullFor is a known optional member of the GitHub change host and a provider with it passes the port check", () => {
  const provider = createGithubProvider({ identity: IDENTITY, transport: stubTransport() });
  assert.equal(typeof capabilityOf(provider, "changeHost.pullFor"), "function");
  assert.deepEqual(checkProvider(provider), []);
});

test("an open pull request of the branch comes back with its number, url, title, author and the neutral state", async () => {
  const { transport, host } = hostOver(answer(node(12)));
  assert.deepEqual(await host.pullFor({ branch: "feat/x", tip: SHA }), { number: 12, url: "https://github.com/acme/widgets/pull/12", title: "pull 12", branch: "feat/x", state: "open", author: "octo" });
  assert.deepEqual(transport.calls[0].args[1], { owner: "acme", name: "widgets", branch: "feat/x" });
});

test("a pull request in the merge queue is enqueued and holds its position", async () => {
  const { host } = hostOver(answer(node(12, { isInMergeQueue: true, mergeQueueEntry: { position: 3 } })));
  const found = await host.pullFor({ branch: "feat/x", tip: SHA });
  assert.deepEqual([found.state, found.position], ["enqueued", 3]);
});

test("a merged pull request holds the head it was merged at and a closed one does not", async () => {
  const merged = await hostOver(answer(node(12, { state: "MERGED", headRefOid: OTHER_SHA }))).host.pullFor({ branch: "feat/x", tip: SHA });
  assert.deepEqual([merged.state, merged.mergedHeadSha], ["merged", OTHER_SHA]);
  const closed = await hostOver(answer(node(12, { state: "CLOSED" }))).host.pullFor({ branch: "feat/x", tip: SHA });
  assert.deepEqual([closed.state, "mergedHeadSha" in closed], ["closed", false]);
});

test("an open pull request wins over an older merged one of the same branch name, and a pull request from a fork is never the answer", async () => {
  const both = hostOver(answer(node(5, { state: "MERGED" }), node(9)));
  assert.equal((await both.host.pullFor({ branch: "feat/x", tip: SHA })).number, 9);
  const fork = hostOver(answer(node(5, { isCrossRepository: true })));
  assert.equal(await fork.host.pullFor({ branch: "main", tip: SHA }), null);
});

test("L3: a pull request from a fork is the answer when the viewer wrote it, so a contribution shows its pull request, and it is not when someone else wrote it", async () => {
  const fromFork = (viewer) => [/pullRequests\(headRefName/, { viewer: { login: viewer }, repository: { pullRequests: { nodes: [node(7, { isCrossRepository: true })] } } }];
  const mine = await hostOver(fromFork("octo")).host.pullFor({ branch: "fix/fix-1", tip: SHA });
  assert.deepEqual([mine?.number, mine?.state, mine?.author], [7, "open", "octo"]);
  assert.equal(await hostOver(fromFork("someone-else")).host.pullFor({ branch: "fix/fix-1", tip: SHA }), null);
});

test("with no open pull request the one whose head is the tip wins, else the most recent one", async () => {
  const nodes = [node(8, { state: "CLOSED", headRefOid: OTHER_SHA }), node(6, { state: "MERGED", headRefOid: SHA })];
  assert.equal((await hostOver(answer(...nodes)).host.pullFor({ branch: "feat/x", tip: SHA })).number, 6);
  assert.equal((await hostOver(answer(...nodes)).host.pullFor({ branch: "feat/x" })).number, 8);
});

test("a branch with no pull request is null, and an empty branch makes no read", async () => {
  const { transport, host } = hostOver(answer());
  assert.equal(await host.pullFor({ branch: "feat/none", tip: SHA }), null);
  for (const query of [{ branch: "" }, { branch: null }, {}, undefined]) assert.equal(await host.pullFor(query), null);
  assert.equal(transport.calls.length, 1);
});

test("a word github sends that mapping.json does not hold is an error", async () => {
  await assert.rejects(hostOver(answer(node(12, { state: "ALIEN" }))).host.pullFor({ branch: "feat/x", tip: SHA }), /ALIEN/);
});

test("the worktree evidence reads a merged pull request of the host as proof that the branch is merged", async () => {
  const { host } = hostOver(answer(node(12, { state: "MERGED", headRefOid: SHA })));
  const found = await mergedEvidence({ git: null, cwd: "/", branch: "feat/x", tip: SHA, defaultRef: null, provider: { pullFor: host.pullFor } });
  assert.deepEqual([found.merged, found.via], [true, "pr"]);
});
