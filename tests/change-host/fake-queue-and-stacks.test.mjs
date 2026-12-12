import assert from "node:assert/strict";
import { test } from "node:test";
import { createChangeHost, mapEnum } from "../../plugins/calmer/skills/calmer/scripts/providers/github/change-host.mjs";
import { createStackRead } from "../../plugins/calmer/skills/calmer/scripts/providers/github/stack-status.mjs";
import { createTransport } from "../../plugins/calmer/skills/calmer/scripts/providers/github/transport.mjs";
import { createFakeGh } from "../helpers/fake-gh/install.mjs";
import { seedWorld } from "../helpers/fake-gh/seed.mjs";

const SLUG = "acme/widgets";
const IDENTITY = { host: "github.com", owner: "acme", repo: "widgets" };
const refOf = (number) => ({ id: `github.com/acme/widgets#${number}`, number });
const SHA = (letter) => letter.repeat(40);

const pull = (number, extra = {}) => ({ number, url: `https://github.com/${SLUG}/pull/${number}`, title: `pull ${number}`, state: "OPEN", headRefName: `feat/${number}`, headRefOid: SHA("a"), isCrossRepository: false, author: { login: "octo" }, isInMergeQueue: false, isMergeQueueEnabled: true, mergeQueueEntry: null, ...extra });
const queued = { state: "QUEUED", position: 2, estimatedTimeToMerge: 120 };
const stackPull = (number, branch, extra = {}) => ({ number, title: `stack ${number}`, state: "open", draft: false, branch, sha: SHA("b"), author: "octo", ...extra });

const WORLD = {
  mergeQueue: { [SLUG]: { 5: pull(5, { isInMergeQueue: true, mergeQueueEntry: queued }), 6: pull(6), 7: pull(7, { state: "MERGED", headRefOid: SHA("c") }) } },
  stacks: { [SLUG]: [
    { id: 9002, number: 43, base: "main", open: false, createdAt: "2026-04-16T10:00:00Z", pulls: [stackPull(201, "closed-one", { state: "closed" })] },
    { id: 9001, number: 42, base: "main", open: true, createdAt: "2026-04-15T10:00:00Z", pulls: [stackPull(101, "user-model"), stackPull(102, "user-api", { draft: true })] },
  ] },
};

function setUp(t, world = WORLD) {
  const fake = createFakeGh(t, { world: seedWorld({ viewer: { login: "octo", id: 7 }, repos: [SLUG, "acme/gadgets"], ...world }) });
  const exec = { run: (tool, args, options = {}) => ({ signal: null, error: null, ...fake.run(args, { input: options.input ?? "" }) }) };
  const scheduler = { run: async (spec, execute) => ({ ...(await execute()), attempts: 1 }) };
  const transport = createTransport({ exec, scheduler, assertSendable: async () => {} });
  return { fake, transport, host: createChangeHost({ transport, identity: IDENTITY }) };
}

const api = (fake, path) => {
  const result = fake.run(["api", path], { input: "" });
  return { ...result, body: result.status === 0 ? JSON.parse(result.stdout) : null };
};

test("a queued pull request is read with its position and wait, and one outside the queue has no entry", async (t) => {
  const { host } = setUp(t);
  const inQueue = await host.queue(refOf(5));
  assert.equal(inQueue.state, "enqueued");
  assert.equal(inQueue.enabled, true);
  assert.equal(inQueue.entry.position, 2);
  assert.equal(inQueue.entry.estimatedSeconds, 120);
  assert.deepEqual(await host.queue(refOf(6)), { state: "open", enabled: true, entry: null });
});

test("a pull request that is not in the world is not found for the queue read", async (t) => {
  const { host } = setUp(t);
  await assert.rejects(host.queue(refOf(99)), /github\.com\/acme\/widgets#99 was not found/);
});

test("the lookup by branch answers the queued pull request with its position and a merged one with its head", async (t) => {
  const { host } = setUp(t);
  const waiting = await host.pullFor({ branch: "feat/5" });
  assert.deepEqual([waiting.state, waiting.number, waiting.position], ["enqueued", 5, 2]);
  const merged = await host.pullFor({ branch: "feat/7", tip: SHA("c") });
  assert.deepEqual([merged.state, merged.number, merged.mergedHeadSha], ["merged", 7, SHA("c")]);
  assert.equal(await host.pullFor({ branch: "feat/none" }), null);
});

test("L3: with no queue seeded for the repository the lookup by branch answers from the pull requests the fork flow created, whatever their state", async (t) => {
  const made = (number, change = {}) => ({ number, html_url: `https://github.com/${SLUG}/pull/${number}`, title: `pull ${number}`, state: "open", headRef: `fix/fix-${number}`, headLogin: "contributor", creator: "octo", baseSlug: SLUG, ...change });
  const { host } = setUp(t, { contrib: { pulls: { [SLUG]: [made(1), made(2, { state: "closed" }), made(3, { state: "closed", merged: true }), made(4, { creator: "mallory" })] } } });
  const asked = Promise.all([1, 2, 3].map(async (number) => host.pullFor({ branch: `fix/fix-${number}` })));
  await assert.doesNotReject(asked);
  const answers = await asked;
  assert.deepEqual(answers.map((found) => [found?.number, found?.state, found?.author]), [[1, "open", "octo"], [2, "closed", "octo"], [3, "merged", "octo"]]);
  assert.equal(await host.pullFor({ branch: "fix/fix-4" }), null, "a fork pull request of someone else was found");
  assert.equal(await host.pullFor({ branch: "fix/none" }), null);
});

test("the stacks of a repository are a list ordered by number and a stack lists its pull requests in stack order", (t) => {
  const { fake } = setUp(t);
  const list = api(fake, `repos/${SLUG}/stacks`);
  assert.equal(list.status, 0);
  assert.deepEqual(list.body.map((stack) => stack.number), [42, 43]);
  const one = api(fake, `repos/${SLUG}/stacks/42`).body;
  assert.deepEqual(one.pull_requests.map((entry) => entry.number), [101, 102]);
  assert.deepEqual([one.base.ref, one.open, one.pull_requests[1].draft, one.pull_requests[0].head.ref], ["main", true, true, "user-model"]);
  assert.equal(one.pull_requests[0].html_url, `https://github.com/${SLUG}/pull/101`);
  assert.equal(one.url, `https://api.github.com/repos/${SLUG}/stacks/42`);
});

test("an unknown stack and an unknown repository answer 404, a repository without stacks lists none, and no read is a forbidden call", (t) => {
  const { fake } = setUp(t);
  const missing = api(fake, `repos/${SLUG}/stacks/99`);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /HTTP 404/);
  assert.match(api(fake, "repos/acme/other/stacks").stderr, /HTTP 404/);
  assert.deepEqual(api(fake, "repos/acme/gadgets/stacks").body, []);
  fake.assertNoForbidden();
});

const readStack = (transport, number, target = {}) => createStackRead({ graphql: async (query, variables) => (await transport.graphql(query, variables)).body.data, mapEnum })({ id: `github.com/acme/widgets#${number}`, owner: "acme", repo: "widgets", number, ...target });

test("the stack read answers the entries in stack order with the position of the asked pull request", async (t) => {
  const { transport, fake } = setUp(t);
  const read = await readStack(transport, 102);
  assert.deepEqual([read.stack.number, read.stack.size, read.stack.base, read.stack.complete], [42, 2, "main", true]);
  assert.deepEqual(read.stack.entries.map((entry) => [entry.position, entry.number, entry.title, entry.state, entry.draft, entry.branch]), [
    [1, 101, "stack 101", "open", false, "user-model"],
    [2, 102, "stack 102", "open", true, "user-api"],
  ]);
  assert.deepEqual(read.entry, { position: 2 });
  assert.deepEqual((await readStack(transport, 201)).stack.entries.map((entry) => entry.state), ["closed"]);
  fake.assertNoForbidden();
});

test("a pull request that is in no stack reads without a stack and an unknown repository is not found", async (t) => {
  const { transport } = setUp(t);
  assert.deepEqual(await readStack(transport, 999), { stack: null, entry: null });
  await assert.rejects(readStack(transport, 1, { owner: "acme", repo: "nope" }), /Could not resolve to a Repository/);
});
