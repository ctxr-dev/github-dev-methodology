import assert from "node:assert/strict";
import { test } from "node:test";
import * as watch from "../../plugins/calmer/skills/calmer/scripts/commands/pr-watch.mjs";
import { withPullState } from "../../plugins/calmer/skills/calmer/scripts/core/status/build.mjs";
import { createChangeHost } from "../../plugins/calmer/skills/calmer/scripts/providers/github/change-host.mjs";
import { IDENTITY, SHA, pullRequestOf, stubTransport } from "../change-host/transport-stub.mjs";
import { DANA, START, clockAt } from "./lib/watch-world.mjs";

const REF = { id: "github.com/acme/widgets#7", number: 7 };
const RED_RUN = { __typename: "CheckRun", name: "build", status: "COMPLETED", conclusion: "FAILURE", isRequired: true, checkSuite: { workflowRun: { runAttempt: 1 } } };
const RED_HEAD = { nodes: [{ commit: { oid: SHA, statusCheckRollup: { state: "FAILURE", contexts: { pageInfo: { hasNextPage: false }, nodes: [RED_RUN] } } } }] };

const raw = (change = {}) => () => ({ repository: { viewerPermission: "WRITE", pullRequest: pullRequestOf({ state: "OPEN", merged: false, closed: false, ...change }) } });
const open = raw();
const queued = (position) => raw({ mergeQueueEntry: { position, state: "QUEUED" } });
const merged = raw({ state: "MERGED", merged: true, closed: true });
const closed = raw({ state: "CLOSED", closed: true });
const red = raw({ head: RED_HEAD });
const ASKED = { __typename: "User", login: "dana", id: "id-dana" };
const RUNNING_RUN = { __typename: "CheckRun", name: "build", status: "IN_PROGRESS", conclusion: null, isRequired: true, checkSuite: { workflowRun: { runAttempt: 1 } } };
const RUNNING_HEAD = { nodes: [{ commit: { oid: SHA, statusCheckRollup: { state: "PENDING", contexts: { pageInfo: { hasNextPage: false }, nodes: [RUNNING_RUN] } } } }] };
const waitingOnDana = raw({ reviewRequests: { nodes: [{ requestedReviewer: ASKED }] } });

const branchPull = (number, branch) => ({ number, url: `https://github.com/acme/widgets/pull/${number}`, title: branch, state: "OPEN", headRefOid: SHA, isInMergeQueue: false, isCrossRepository: false, mergeQueueEntry: null, author: { login: "octo" } });
const lease = (branch) => ({ key: "ABC-1", branch, state: "held" });

function worldOf({ reads, pulls = {}, held = null, lookupFails = false }) {
  const clock = clockAt();
  let at = 0;
  const transport = stubTransport({
    graphql: [
      [/stackEntry/, { repository: { pullRequest: { stackEntry: null, stack: null } } }],
      [/query Snapshot/, () => reads[Math.min(at++, reads.length - 1)]()],
      [/query PullsOfBranch/, (_query, variables) => {
        if (lookupFails) throw new Error("the lookup failed");
        return { viewer: { login: "octo" }, repository: { pullRequests: { nodes: pulls[variables.branch] ?? [] } } };
      }],
    ],
    rest: [[/permission$/, { role_name: "write", permission: "write" }]],
  });
  const output = [];
  const ctx = {
    changeHost: createChangeHost({ transport, identity: IDENTITY, now: clock.now }), identity: IDENTITY, lease: held,
    runtime: { config: (key) => ({ "review.reviewers": DANA })[key] },
    now: clock.now, sleep: clock.sleep, random: () => 0.5, output: { line: async (text) => output.push(text) },
  };
  return { ctx, clock, output, calls: transport.calls, reads: () => at };
}

async function events(args, options) {
  const world = worldOf(options);
  const result = await watch.run(["7", "--events", ...args], world.ctx);
  return { world, exit: result.exit, lines: world.output.map((text) => JSON.parse(text)) };
}

test("the provider snapshot of a merged pull request says merged and of a closed one says closed, with the value that status gives", async () => {
  const host = worldOf({ reads: [merged, closed, open, queued(2)] }).ctx.changeHost;
  const [mergedRead, closedRead, openRead, queuedRead] = [await host.snapshot(REF), await host.snapshot(REF), await host.snapshot(REF), await host.snapshot(REF)];
  assert.deepEqual(mergedRead.queue, { position: 0, state: "merged" });
  assert.deepEqual(closedRead.queue, { position: 0, state: "closed" });
  assert.equal(openRead.queue, null);
  assert.deepEqual(queuedRead.queue, { position: 2, state: "queued" });
  assert.deepEqual(withPullState(openRead, { number: 7, state: "merged" }).queue, mergedRead.queue);
  assert.deepEqual(withPullState(openRead, { number: 7, state: "closed" }).queue, closedRead.queue);
});

test("the query that reads the snapshot asks for the merged and the closed state of the pull request", async () => {
  const world = worldOf({ reads: [open] });
  await world.ctx.changeHost.snapshot(REF);
  const asked = world.calls.find((call) => /query Snapshot/.test(call.subject)).subject;
  assert.match(asked, /^\s+merged$/m);
  assert.match(asked, /^\s+closed$/m);
});

test("pr watch follows a queued pull request until it is merged and then ends with exit 0", async () => {
  const { exit, lines } = await events(["--bounded", "600"], { reads: [queued(2), queued(1), merged] });
  assert.equal(exit, 0);
  assert.deepEqual(lines.map((line) => [line.event, line.reason, line.position]), [["queue", "queued", 2], ["queue", "queued", 1], ["merged", "merged", undefined]]);
});

test("pr watch ends with exit 0 on a closed pull request instead of asking for a merge", async () => {
  const { exit, lines } = await events(["--bounded", "600"], { reads: [closed] });
  assert.equal(exit, 0);
  assert.deepEqual(lines.map((line) => [line.event, line.reason, line.needs_you]), [["closed", "closed", false]]);
});

test("pr watch exits 1 with left_queue when a queued pull request is open and out of the queue on two reads in a row", async () => {
  const { exit, lines, world } = await events(["--bounded", "600"], { reads: [queued(2), open, open, open] });
  assert.equal(exit, 1);
  assert.deepEqual(lines.map((line) => [line.event, line.reason, line.needs_you]), [["queue", "queued", false], ["queue", "left_queue", true]]);
  assert.equal(world.reads(), 3);
});

test("one read without a queue entry between a queued read and a merged read is not a left queue", async () => {
  const { exit, lines } = await events(["--bounded", "600"], { reads: [queued(1), open, merged] });
  assert.equal(exit, 0);
  assert.deepEqual(lines.map((line) => line.reason), ["queued", "merged"]);
});

test("a pull request that was never queued is not a left queue", async () => {
  const stillRunning = raw({ head: RUNNING_HEAD, reviewRequests: { nodes: [{ requestedReviewer: ASKED }] } });
  const { exit, lines, world } = await events(["--bounded", "130"], { reads: [stillRunning] });
  assert.equal(lines.some((line) => line.reason === "left_queue"), false);
  assert.deepEqual([exit, world.reads() > 2], [3, true]);
});

test("a pull request that waits only on a person ends the watch at once and was never read as a left queue", async () => {
  const { exit, lines, world } = await events(["--bounded", "130"], { reads: [waitingOnDana] });
  assert.equal(lines.some((line) => line.reason === "left_queue"), false);
  assert.deepEqual([exit, world.reads()], [0, 1]);
});

test("a red check on the pull request of the lease ends the watch at once, on the turn of the agent", async () => {
  const pulls = { "feat/abc-1": [branchPull(7, "feat/abc-1")] };
  const { exit, lines, world } = await events(["--bounded", "600"], { reads: [red], pulls, held: lease("feat/abc-1") });
  assert.equal(exit, 3);
  assert.deepEqual(lines.map((line) => [line.event, line.reason, line.needs_you]), [["ci", "ci_red", false]]);
  assert.equal(world.clock.time, START);
  assert.equal(world.reads(), 1);
});

test("the line of a red on the agent's own turn names no person to wait for, and no still-waiting line follows", async () => {
  const world = worldOf({ reads: [red], pulls: { "feat/abc-1": [branchPull(7, "feat/abc-1")] }, held: lease("feat/abc-1") });
  const result = await watch.run(["7", "--bounded", "600"], world.ctx);
  assert.equal(result.exit, 3);
  assert.equal(world.output.length, 1);
  assert.match(world.output[0], /#7 ci: ci_red$/);
});

test("the same red with no lease is the user's turn and ends with exit 4", async () => {
  const { exit, lines } = await events(["--bounded", "600"], { reads: [red] });
  assert.equal(exit, 4);
  assert.deepEqual(lines.map((line) => [line.reason, line.needs_you]), [["ci_red", true]]);
});

test("a lease of the folder that belongs to another pull request is no lease of the watched one", async () => {
  const pulls = { "feat/a": [branchPull(11, "feat/a")], "feat/b": [branchPull(12, "feat/b")] };
  const other = await events(["--bounded", "600"], { reads: [red], pulls, held: lease("feat/a") });
  assert.deepEqual([other.exit, other.lines[0].needs_you], [4, true]);
  const own = await events(["--bounded", "600"], { reads: [red], pulls: { "feat/b": [branchPull(7, "feat/b")] }, held: lease("feat/b") });
  assert.deepEqual([own.exit, own.lines[0].needs_you], [3, false]);
});

test("a lease whose pull request cannot be looked up hands the red to the user and not to the agent", async () => {
  const { exit, lines } = await events(["--bounded", "600"], { reads: [red], held: lease("feat/abc-1"), lookupFails: true });
  assert.deepEqual([exit, lines[0].needs_you], [4, true]);
});

test("the pull request of the lease is looked up once for the whole watch, not on every poll", async () => {
  const pulls = { "feat/abc-1": [branchPull(7, "feat/abc-1")] };
  const { exit, world } = await events(["--bounded", "600"], { reads: [queued(3), queued(2), queued(1), merged], pulls, held: lease("feat/abc-1") });
  assert.equal(exit, 0);
  assert.equal(world.calls.filter((call) => /query PullsOfBranch/.test(call.subject)).length, 1);
});

test("a watch with no lease asks the host nothing about branches", async () => {
  const { exit, world } = await events(["--bounded", "600"], { reads: [queued(1), merged] });
  assert.equal(exit, 0);
  assert.equal(world.calls.some((call) => /PullsOfBranch/.test(call.subject)), false);
});
