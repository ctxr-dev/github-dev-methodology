import assert from "node:assert/strict";
import { test } from "node:test";
import { createGovernance } from "../../plugins/calmer/skills/calmer/scripts/providers/github/governance.mjs";
import { IDENTITY, stubTransport } from "./transport-stub.mjs";

const review = (login, type = "User") => ({ author: login === null ? null : { login, __typename: type } });
const pull = (author, ...reviews) => ({ __typename: "PullRequest", author: { login: author }, reviews: { nodes: reviews } });

function worldOf(nodes) {
  const transport = stubTransport({ graphql: [[/search\(/, { search: { nodes } }]] });
  return { transport, governance: createGovernance({ transport, identity: IDENTITY }) };
}

test("recentReviewers counts the pull requests each person reviewed, once per pull request", async () => {
  const { governance } = worldOf([
    pull("me", review("dana"), review("dana"), review("lee")),
    pull("me", review("dana")),
    pull("me", review("lee")),
    pull("me", review("dana")),
  ]);
  assert.deepEqual(await governance.recentReviewers(), [
    { login: "dana", reviewed: 3 },
    { login: "lee", reviewed: 2 },
  ]);
});

test("recentReviewers leaves out bots, the author of the pull request and reviews without an author", async () => {
  const { governance } = worldOf([
    pull("me", review("copilot-pull-request-reviewer", "Bot"), review("me"), review(null), review("dana")),
    { __typename: "Issue" },
  ]);
  assert.deepEqual(await governance.recentReviewers(), [{ login: "dana", reviewed: 1 }]);
});

test("recentReviewers orders equal counts by login", async () => {
  const { governance } = worldOf([pull("me", review("zed"), review("amy"))]);
  assert.deepEqual((await governance.recentReviewers()).map((person) => person.login), ["amy", "zed"]);
});

test("recentReviewers asks for the last 30 pull requests of the signed-in person in this repository", async () => {
  const { governance, transport } = worldOf([]);
  assert.deepEqual(await governance.recentReviewers(), []);
  const [call] = transport.calls.filter((entry) => entry.kind === "graphql");
  assert.equal(call.args[1].query, "repo:acme/widgets is:pr author:@me sort:created-desc");
  assert.equal(call.args[1].first, 30);
});
