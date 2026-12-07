import assert from "node:assert/strict";
import { test } from "node:test";
import { productionContext } from "../../plugins/calmer/skills/calmer/scripts/bootstrap.mjs";
import { productionRequestTransport } from "../../plugins/calmer/skills/calmer/scripts/bootstrap/production-ports.mjs";
import { tmpDir } from "./lib/tmp.mjs";

const HTTP_OK = 'HTTP/2.0 200 OK\r\nx-github-request-id: R1\r\n\r\n{"node_id":"U_1"}';
const passThrough = { run: async (spec, execute) => ({ ...(await execute()), attempts: 1 }) };
const isLoginRead = (args) => args.includes("--jq");
const sendable = async () => {};
const GITHUB = { host: "github.com", owner: "o", repo: "r" };

function fakeGh() {
  const calls = [];
  const run = (tool, args) => (calls.push({ tool, args }), { stderr: "", error: null, ...(isLoginRead(args) ? { status: 0, stdout: "meshin-dev\n" } : { status: 0, stdout: HTTP_OK }) });
  return { calls, run };
}

function transportOf(gh, { home = "/h", identity = GITHUB } = {}) {
  return productionRequestTransport({ home: () => home, identity: () => identity, atomic: () => ({}), exec: () => gh, assertSendable: sendable, makeScheduler: () => passThrough });
}

test("the request transport of the context builds on first use and sends a read as gh api -i through the scheduler", async () => {
  const gh = fakeGh();
  const transport = transportOf(gh);
  assert.deepEqual(gh.calls, []);
  const answer = await transport.rest("GET", "users/dana");
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.body, { node_id: "U_1" });
  assert.deepEqual(gh.calls[0].args, ["api", "user", "--jq", ".login"]);
  assert.equal(gh.calls[1].args[0], "api");
  assert.equal(gh.calls[1].args[1], "-i");
  assert.equal(gh.calls[1].args.at(-1), "users/dana");
  assert.equal(gh.calls[1].args.includes("--hostname"), false);
});

test("the request transport names the host of the repository on a second host", async () => {
  const gh = fakeGh();
  await transportOf(gh, { identity: { ...GITHUB, host: "ghe.example.com" } }).rest("GET", "users/dana");
  assert.ok(gh.calls.every((call) => call.args.includes("--hostname") && call.args.includes("ghe.example.com")));
});

test("a repository with no host, or a local one, is read on github.com", async () => {
  for (const identity of [undefined, null, { host: "local", owner: "", repo: "tool" }]) {
    const gh = fakeGh();
    await transportOf(gh, { identity }).rest("GET", "users/dana");
    assert.equal(gh.calls.length, 2);
    assert.ok(gh.calls.every((call) => !call.args.includes("--hostname")));
  }
});

test("before calmer is set up the request transport refuses and runs nothing", async () => {
  const gh = fakeGh();
  await assert.rejects(transportOf(gh, { home: null }).rest("GET", "users/dana"), /calmer is not set up on this machine/);
  assert.deepEqual(gh.calls, []);
});

test("the composed context carries the request transport as a hidden member", async (t) => {
  const dir = tmpDir(t, "context-transport-");
  const ctx = await productionContext({ account: dir, env: {}, cwd: dir, exec: fakeGh() })({});
  assert.equal(typeof ctx.transport.rest, "function");
  assert.equal(typeof ctx.transport.graphql, "function");
  assert.equal(Object.keys(ctx).includes("transport"), false);
  await assert.rejects(ctx.transport.rest("GET", "users/dana"), /calmer is not set up on this machine/);
});
