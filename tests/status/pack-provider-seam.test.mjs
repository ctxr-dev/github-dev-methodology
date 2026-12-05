import assert from "node:assert/strict";
import { test } from "node:test";
import { ACCEPTANCE, PERMISSIONS, issue, makeWorld, text } from "./lib/pack-world.mjs";
import { load } from "./lib/paths.mjs";

const { createContextPack } = await load("core/context/pack.mjs");
const { createWorkItems } = await load("providers/github/work-items.mjs");

const IDENTITY = { host: "github.com", owner: "acme", repo: "widgets" };
const BOT = { __typename: "Bot", login: "copilot-pull-request-reviewer", id: "BOT_1" };
const STRANGER = { __typename: "User", login: "mallory", id: "USER_9" };
const NO_ACCESS = { permission: "none", role_name: "none" };
const REVIEWERS = { copilot: { when: "always", rules: {}, kind: "bot", who: "copilot-pull-request-reviewer[bot]", id: "BOT_1" } };

const transportOf = (nodes) => ({
  graphql: async () => ({ status: 200, body: { data: { repository: { issue: { comments: { pageInfo: { hasNextPage: false, endCursor: null }, nodes } } } } } }),
  rest: async () => ({ status: 200, body: {} }),
});

const noted = (author, body) => ({ author, authorAssociation: "NONE", body });

async function packOver(nodes) {
  const world = makeWorld({ issues: [issue(12, { body: ACCEPTANCE })], reviewers: REVIEWERS, permissions: { octo: PERMISSIONS.octo, [BOT.login]: NO_ACCESS, [STRANGER.login]: NO_ACCESS } });
  const store = createWorkItems({ transport: transportOf(nodes), identity: IDENTITY });
  const pack = createContextPack({ config: (key) => world.values[key], workItems: { ...world.workItems, comments: store.comments }, permissionOf: world.permissionOf, readFile: () => "" });
  return text(await pack({ key: "12" }));
}

test("the comment reader of the provider and the pack agree: a configured bot reviewer is kept by node id and kind", async () => {
  const joined = await packOver([noted(BOT, "keep the header row")]);
  assert.match(joined, /keep the header row/);
});

test("the comment reader of the provider and the pack agree: a stranger with the same text is left out", async () => {
  const joined = await packOver([noted(STRANGER, "keep the header row")]);
  assert.equal(joined.includes("keep the header row"), false);
  assert.match(joined, /left out of this context: 1 comment/);
});
