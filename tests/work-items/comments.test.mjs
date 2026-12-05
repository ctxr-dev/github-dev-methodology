import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./lib/load.mjs";

const provider = await load("providers/github/work-items.mjs");
const { capabilityOf, checkProvider } = await load("core/ports.mjs");
const identity = { host: "github.com", owner: "o", repo: "r" };

const note = (login, association, body, author = {}) => ({ author: login === null ? null : { __typename: "User", login, id: `U_${login}`, ...author }, authorAssociation: association, body });

function transportOver(rows, { missing = false, pageSize = 2 } = {}) {
  const calls = [];
  return {
    calls,
    graphql: async (query, variables) => {
      calls.push({ query, variables });
      if (missing) return { status: 200, body: { data: { repository: { issue: null } } } };
      const start = variables.after === null || variables.after === undefined ? 0 : Number(variables.after);
      const nodes = rows.slice(start, start + pageSize);
      const comments = { pageInfo: { hasNextPage: start + pageSize < rows.length, endCursor: String(start + pageSize) }, nodes };
      return { status: 200, body: { data: { repository: { issue: { comments } } } } };
    },
    rest: async () => ({ status: 200, body: {} }),
  };
}

const storeOver = (transport) => provider.createWorkItems({ transport, identity });

test("comments is a known optional member of the work-item store and a provider with it passes the port check", () => {
  const store = storeOver(transportOver([]));
  assert.equal(typeof capabilityOf({ workItems: store }, "workItems.comments"), "function");
  assert.deepEqual(checkProvider({ id: "github-issues", workItems: store }), []);
});

test("comments reads every page and returns who, kind, node id, association and text for each one", async () => {
  const transport = transportOver([note("octo", "OWNER", "one"), note("bob", "NONE", "two"), note(null, "NONE", "three"), note("amy", "MEMBER", null), note("copilot-pull-request-reviewer", "NONE", "five", { __typename: "Bot", id: "BOT_1" })]);
  const found = await storeOver(transport).comments(7);
  assert.deepEqual(found, [
    { who: "octo", kind: "human", id: "U_octo", association: "OWNER", text: "one" },
    { who: "bob", kind: "human", id: "U_bob", association: "NONE", text: "two" },
    { who: "ghost", kind: "human", id: null, association: "NONE", text: "three" },
    { who: "amy", kind: "human", id: "U_amy", association: "MEMBER", text: "" },
    { who: "copilot-pull-request-reviewer", kind: "bot", id: "BOT_1", association: "NONE", text: "five" },
  ]);
  assert.equal(transport.calls.length, 3);
  assert.deepEqual([transport.calls[0].variables.owner, transport.calls[0].variables.name, transport.calls[0].variables.number], ["o", "r", 7]);
});

test("comments of an issue that does not exist is an empty list", async () => {
  assert.deepEqual(await storeOver(transportOver([], { missing: true })).comments(99), []);
});

test("comments refuses a number that is not a whole number before any read", async () => {
  const transport = transportOver([]);
  await assert.rejects(storeOver(transport).comments("x"), TypeError);
  await assert.rejects(storeOver(transport).comments(0), TypeError);
  assert.equal(transport.calls.length, 0);
});

test("comments stops with an error rather than a silent cut when an issue holds more than the cap", async () => {
  const rows = Array.from({ length: provider.MAX_COMMENTS + 1 }, (_, at) => note("octo", "OWNER", `c${at}`));
  await assert.rejects(storeOver(transportOver(rows, { pageSize: 100 })).comments(3), /more than 500 comments/);
});
