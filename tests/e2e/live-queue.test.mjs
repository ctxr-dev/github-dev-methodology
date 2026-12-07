import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeQueueScenario, rulesetsScenario } from "../../e2e/live/scenarios/queue.mjs";
import { STANDING_RULESET } from "../../e2e/live/rulesets.mjs";
import { POLL_ATTEMPTS } from "../../e2e/live/support.mjs";
import { QUEUE_PARAMETERS, failed, httpError, names, rule, ruleset, withoutRule } from "./live-fixtures.mjs";
import { BASE, ENTRY, HEAD, NAMES, PULL, REPO, queueWorld } from "./live-queue-world.mjs";

const play = (world) => mergeQueueScenario(NAMES, world.sharedState, { wait: world.wait }).run(world.context);
const writes = (world) => world.calls.filter((call) => !call.startsWith("GET ") && call !== "graphql queue-read" && call !== "graphql entry-read");

test("a pull request into the default branch is queued by the standing ruleset, read as queued, and dequeued with the id of its entry", async () => {
  const world = queueWorld();
  const { checks } = await play(world);
  assert.deepEqual(failed(checks), []);
  assert.ok(checks.length >= 12);
  assert.deepEqual(world.created.refs, [{ ref: `refs/heads/${NAMES.queueBranch}`, sha: BASE }]);
  assert.equal(world.created.file.branch, NAMES.queueBranch);
  assert.equal(world.created.pull.base, "main");
  assert.equal(world.created.pull.head, NAMES.queueBranch);
  assert.ok(world.created.pull.title.includes(NAMES.runId));
  assert.deepEqual(world.created.merge, { sha: HEAD, merge_method: "squash" });
  assert.equal(world.created.dequeue, ENTRY);
  assert.equal(world.state.dequeued, true);
  assert.equal(world.state.merged, false);
});

test("the run waits for the queue to show the entry, one pause per read, and does not wait when the first read shows it", async () => {
  const slow = queueWorld({ visibleAfter: 3 });
  assert.deepEqual(failed((await play(slow)).checks), []);
  assert.equal(slow.waits.length, 3);
  const quick = queueWorld({ visibleAfter: 0 });
  assert.deepEqual(failed((await play(quick)).checks), []);
  assert.equal(quick.waits.length, 0);
});

test("a sandbox without the standing ruleset fails one check that names the ruleset and the owner step, and nothing is written", async () => {
  const world = queueWorld({ rulesets: [] });
  const { checks } = await play(world);
  const found = failed(checks);
  assert.equal(found.length, 1);
  assert.match(found[0].name, new RegExp(STANDING_RULESET));
  assert.match(found[0].detail, /docs\/dev\/sandbox\.md/);
  assert.deepEqual(writes(world), []);
});

test("a plan-gated ruleset list is recorded unavailable with the words of the server, and any other refusal fails with its words", async () => {
  const state = { defaultBranch: "main", baseSha: BASE };
  const gated = () => httpError(403, "Upgrade to GitHub Pro or make this repository public to enable this feature.");
  for (const scenario of [mergeQueueScenario(NAMES, state, { wait: async () => {} }), rulesetsScenario(state)]) assert.match((await scenario.run({ gh: gated })).unavailable, /Upgrade to GitHub Pro/);
  const refused = await mergeQueueScenario(NAMES, state, { wait: async () => {} }).run({ gh: () => httpError(500, "Server Error") });
  assert.equal(refused.unavailable, undefined);
  assert.match(failed(refused.checks)[0].detail, /Server Error/);
});

test("a scenario that did not get the head of the default branch from the seed fails without a call", async () => {
  const world = queueWorld();
  const { checks } = await mergeQueueScenario(NAMES, {}, { wait: world.wait }).run(world.context);
  assert.match(failed(checks)[0].name, /head of the default branch/);
  assert.deepEqual(writes(world), []);
});

test("a merge request that GitHub refuses fails the check with its words and queues, dequeues and merges nothing", async () => {
  const world = queueWorld({ merge: "refuse" });
  const { checks } = await play(world);
  assert.match(failed(checks)[0].detail, /rule violations/);
  assert.equal(world.created.dequeue, null);
  assert.equal(world.state.merged, false);
});

test("a pull request that merges straight into the default branch fails the queue check and the default branch check, and is never dequeued", async () => {
  const world = queueWorld({ merge: "direct" });
  const { checks } = await play(world);
  assert.match(names(failed(checks)), /is in the merge queue/);
  assert.match(names(failed(checks)), /default branch did not move/);
  assert.equal(world.created.dequeue, null);
});

test("a pull request that never enters the queue fails after the attempt limit and is never dequeued", async () => {
  const world = queueWorld({ visibleAfter: Number.POSITIVE_INFINITY });
  const { checks } = await play(world);
  assert.match(names(failed(checks)), /is in the merge queue/);
  assert.equal(world.waits.length, POLL_ATTEMPTS - 1);
  assert.equal(world.created.dequeue, null);
});

test("a dequeue that GitHub refuses fails with the words of GitHub and the pull request is still reported as queued", async () => {
  const world = queueWorld({ dequeue: "fail" });
  const { checks } = await play(world);
  const found = failed(checks);
  assert.match(found[0].name, /dequeued/);
  assert.match(found[0].detail, /Could not dequeue/);
  assert.ok(found.some((check) => /left the merge queue/.test(check.name)));
});

test("a default branch that moved during the scenario fails the check that reads its head", async () => {
  const world = queueWorld({ tipAfter: "e".repeat(40) });
  const { checks } = await play(world);
  assert.match(names(failed(checks)), /default branch did not move/);
});

test("the pull request of the scenario is left open for the cleanup, which closes every pull request of the run", async () => {
  const world = queueWorld();
  await play(world);
  assert.ok(!world.calls.some((call) => call.startsWith("PATCH ")), "the scenario closes nothing itself");
  assert.ok(world.calls.includes(`GET ${REPO}/pulls/${PULL}`));
});

test("the rulesets scenario passes for the standing ruleset and fails, naming the owner step, for a sandbox without it", async () => {
  const state = { defaultBranch: "main" };
  const serve = (rulesets) => queueWorld({ rulesets }).gh;
  assert.deepEqual(failed((await rulesetsScenario(state).run({ gh: serve([ruleset()]) })).checks), []);
  const none = await rulesetsScenario(state).run({ gh: serve([]) });
  assert.match(failed(none.checks)[0].detail, /docs\/dev\/sandbox\.md/);
  const noQueue = await rulesetsScenario(state).run({ gh: serve([withoutRule("merge_queue")]) });
  assert.match(names(failed(noQueue.checks)), /merge_queue/);
});

test("the rulesets scenario fails a queue that merges a lone entry, one that merges by another method and a rule that wants approvals", async () => {
  const state = { defaultBranch: "main" };
  const run = async (rules) => failed((await rulesetsScenario(state).run({ gh: queueWorld({ rulesets: [ruleset({ rules })] }).gh })).checks);
  const queue = (changes) => rule("merge_queue", { ...QUEUE_PARAMETERS, ...changes });
  assert.match(names(await run([queue({ min_entries_to_merge: 1 })])), /lone entry/);
  assert.match(names(await run([queue({ merge_method: "REBASE" })])), /squash/i);
  const approvals = await run([queue({}), rule("pull_request", { required_approving_review_count: 1 })]);
  assert.match(names(approvals), /approving review/);
});
