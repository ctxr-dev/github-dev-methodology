import assert from "node:assert/strict";
import { test } from "node:test";
import { capabilityOf, checkProvider } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { createGithubProvider } from "../../plugins/calmer/skills/calmer/scripts/providers/github/adapter.mjs";
import { createChangeHost } from "../../plugins/calmer/skills/calmer/scripts/providers/github/change-host.mjs";
import { IDENTITY, stubTransport } from "./transport-stub.mjs";

const pull = (number, branch, change = {}) => ({ number, title: `pull ${number}`, headRefName: branch, isCrossRepository: false, author: { login: "octo" }, ...change });
const page = (nodes, next = null) => ({ viewer: { login: "octo" }, repository: { pullRequests: { nodes, pageInfo: { hasNextPage: next !== null, endCursor: next } } } });
const hostOver = (answer) => {
  const transport = stubTransport({ graphql: [[/OpenPullsOfMine/, answer]] });
  return { transport, host: createChangeHost({ transport, identity: IDENTITY }) };
};
const pagesOf = (...pages) => (_query, variables) => pages[variables.after === null ? 0 : Number(variables.after)];

test("openPullsOfMine is a known optional member of the GitHub change host and a provider with it passes the port check", () => {
  const provider = createGithubProvider({ identity: IDENTITY, transport: stubTransport() });
  assert.equal(typeof capabilityOf(provider, "changeHost.openPullsOfMine"), "function");
  assert.deepEqual(checkProvider(provider), []);
});

test("it lists the open pull requests the viewer opened as branch, number and title, in the order read", async () => {
  const { transport, host } = hostOver(pagesOf(page([pull(1, "feat/a"), pull(2, "feat/b", { author: { login: "someone" } }), pull(3, "fix/c")])));
  const found = await host.openPullsOfMine();
  assert.deepEqual(found, [{ branch: "feat/a", number: 1, title: "pull 1" }, { branch: "fix/c", number: 3, title: "pull 3" }]);
  assert.ok(Object.isFrozen(found) && found.every((entry) => Object.isFrozen(entry)));
  assert.deepEqual(transport.calls[0].args[1], { owner: "acme", name: "widgets", after: null });
  assert.match(transport.calls[0].args[0], /states: OPEN/);
});

test("a pull request from a fork and a pull request with no author are not listed", async () => {
  const { host } = hostOver(pagesOf(page([pull(4, "feat/fork", { isCrossRepository: true }), pull(5, "feat/ghost", { author: null }), pull(6, "feat/own")])));
  assert.deepEqual(await host.openPullsOfMine(), [{ branch: "feat/own", number: 6, title: "pull 6" }]);
});

test("it follows the cursor until the last page and keeps the order across pages", async () => {
  const { transport, host } = hostOver(pagesOf(page([pull(1, "a")], "1"), page([pull(2, "b")], "2"), page([pull(3, "c")])));
  assert.deepEqual((await host.openPullsOfMine()).map((entry) => entry.number), [1, 2, 3]);
  assert.deepEqual(transport.calls.map((call) => call.args[1].after), [null, "1", "2"]);
});

test("it refuses to answer from a partial read when there are more pages than it will follow", async () => {
  const { transport, host } = hostOver(() => page([pull(1, "a")], "more"));
  await assert.rejects(() => host.openPullsOfMine(), /acme\/widgets has more open pull requests than one read can hold/);
  assert.equal(transport.calls.length, 10);
});

test("it says so when github does not name the viewer or does not find the repository", async () => {
  await assert.rejects(() => hostOver(() => ({ viewer: null, repository: { pullRequests: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } } } })).host.openPullsOfMine(), /github did not say who the viewer is/);
  await assert.rejects(() => hostOver(() => ({ viewer: { login: "octo" }, repository: null })).host.openPullsOfMine(), /acme\/widgets was not found/);
});

test("a viewer with no open pull request gets an empty list and one read", async () => {
  const { transport, host } = hostOver(pagesOf(page([pull(7, "x", { author: { login: "other" } })])));
  assert.deepEqual(await host.openPullsOfMine(), []);
  assert.equal(transport.calls.length, 1);
});
