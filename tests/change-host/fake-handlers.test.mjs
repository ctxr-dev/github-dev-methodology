import assert from "node:assert/strict";
import { test } from "node:test";
import { createChangeHost } from "../../plugins/calmer/skills/calmer/scripts/providers/github/change-host.mjs";
import { createTransport } from "../../plugins/calmer/skills/calmer/scripts/providers/github/transport.mjs";
import { createFakeGh } from "../helpers/fake-gh/install.mjs";
import { seedWorld } from "../helpers/fake-gh/seed.mjs";

const SLUG = "acme/widgets";
const IDENTITY = { host: "github.com", owner: "acme", repo: "widgets" };
const thread = (id, extra = {}) => [id, { repo: SLUG, number: 5, comments: [], isResolved: false, ...extra }];

function setUp(t, extra = {}) {
  const fake = createFakeGh(t, { world: seedWorld({ viewer: { login: "octo", id: 7 }, repos: [SLUG], threads: Object.fromEntries([thread("T1"), thread("T2", { isResolved: true })]), runs: { [`${SLUG}#77`]: {} }, ...extra }) });
  const exec = { run: (tool, args, options = {}) => ({ signal: null, error: null, ...fake.run(args, { input: options.input ?? "" }) }) };
  const scheduler = { run: async (spec, execute) => ({ ...(await execute()), attempts: 1 }) };
  const transport = createTransport({ exec, scheduler, assertSendable: async () => {} });
  return { fake, host: createChangeHost({ transport, identity: IDENTITY }) };
}

test("a reply lands on the thread of the world and the host answers with the comment id and url", async (t) => {
  const { fake, host } = setUp(t);
  const first = await host.reply({ threadId: "T1", body: "fixed in abc1234" });
  const second = await host.reply({ threadId: "T1", body: "and in def5678" });
  assert.deepEqual([first.posted, second.posted], [true, true]);
  assert.notEqual(first.id, second.id);
  assert.match(first.url, /^https:\/\/github\.com\/acme\/widgets\/pull\/5#discussion_/);
  assert.deepEqual((await fake.world()).threads.T1.comments.map((comment) => comment.body), ["fixed in abc1234", "and in def5678"]);
});

test("resolving marks the thread resolved and an unknown thread fails with the host's words", async (t) => {
  const { fake, host } = setUp(t);
  assert.deepEqual(await host.resolveThread({ threadId: "T1" }), { resolved: true });
  assert.equal((await fake.world()).threads.T1.isResolved, true);
  await assert.rejects(host.resolveThread({ threadId: "NOPE" }), /Could not resolve to a node/);
  await assert.rejects(host.reply({ threadId: "NOPE", body: "x" }), /Could not resolve to a node/);
});

test("a rerun is counted on the run and an unknown run is a 404", async (t) => {
  const { fake, host } = setUp(t);
  assert.deepEqual(await host.rerunChecks({ runId: 77 }), { rerun: true });
  await host.rerunChecks({ runId: 77 });
  assert.equal((await fake.world()).runs[`${SLUG}#77`].reruns, 2);
  await assert.rejects(host.rerunChecks({ runId: 78 }), /404/);
});

test("none of the three writes is a forbidden call for the fake", async (t) => {
  const { fake, host } = setUp(t);
  await host.reply({ threadId: "T1", body: "x" });
  await host.resolveThread({ threadId: "T1" });
  await host.rerunChecks({ runId: 77 });
  fake.assertNoForbidden();
  assert.equal(fake.calls().length, 3);
});
