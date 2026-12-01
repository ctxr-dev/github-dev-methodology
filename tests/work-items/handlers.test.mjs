import assert from "node:assert/strict";
import test from "node:test";
import { SKILL, REPO } from "./lib/load.mjs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const base = pathToFileURL(join(REPO, "tests", "helpers", "fake-gh")).href;
const create = await import(`${base}/handlers/create-issue.mjs`);
const blocked = await import(`${base}/handlers/add-blocked-by.mjs`);
const { nodeId } = await import(`${base}/seed.mjs`);
const { emptyWorld } = await import(`${base}/world.mjs`);

const world = () => emptyWorld({ viewer: { login: "me", id: 1 }, repos: { "o/r": { id: 5 } } });
const context = { nextId: (() => { let id = 100; return () => (id += 1); })(), now: () => "2026-01-01T00:00:00Z" };
const request = (operation, input) => ({ graphql: { operation, type: "mutation", roots: [], variables: { input } } });
const input = (extra = {}) => ({ repositoryId: nodeId("Repository", 5), title: "T", body: "b", ...extra });
const create1 = (state, extra) => create.handle(request("CreateIssue", input(extra)), state, context).body;

test("the handlers match only their own operation", () => {
  assert.equal(create.match(request("CreateIssue", {})), true);
  assert.equal(create.match(request("Other", {})), false);
  assert.equal(blocked.match(request("AddBlockedBy", {})), true);
  assert.equal(blocked.match({ graphql: null }), false);
});

test("createIssue numbers issues per repository and keeps the metadata", () => {
  const state = world();
  const first = create1(state, { issueTypeId: "T", labelIds: ["L"], parentIssueId: "P" });
  const second = create1(state, {});
  assert.deepEqual([first.data.createIssue.issue.number, second.data.createIssue.issue.number], [1, 2]);
  assert.deepEqual([state.workItems.issues["o/r"][0].typeId, state.workItems.issues["o/r"][0].parentId], ["T", "P"]);
});

test("an unknown repository or a blank title is a GraphQL error", () => {
  assert.equal(create1(world(), { repositoryId: "nope" }).errors[0].type, "NOT_FOUND");
  assert.equal(create1(world(), { title: "  " }).errors[0].type, "UNPROCESSABLE");
});

test("a lost response stores the issue and answers 502, and a dropped field is not stored", () => {
  const state = world();
  state.workItems = { issues: {}, loseResponses: 1, dropFields: ["F1"] };
  const lost = create.handle(request("CreateIssue", input({ issueFields: [{ fieldId: "F1" }, { fieldId: "F2" }] })), state, context);
  assert.equal(lost.status, 502);
  assert.deepEqual(state.workItems.issues["o/r"][0].fieldValues, [{ fieldId: "F2" }]);
});

test("addBlockedBy links once and a repeat says the dependency already exists", () => {
  const state = world();
  create1(state, {});
  create1(state, {});
  const [one, two] = state.workItems.issues["o/r"];
  const link = () => blocked.handle(request("AddBlockedBy", { issueId: two.id, blockingIssueId: one.id }), state, context).body;
  assert.equal(link().data.addBlockedBy.issue.id, two.id);
  assert.match(link().errors[0].message, /already exists/);
  assert.equal(blocked.handle(request("AddBlockedBy", { issueId: "x", blockingIssueId: one.id }), state, context).body.errors[0].type, "NOT_FOUND");
  assert.ok(SKILL.length > 0);
});
