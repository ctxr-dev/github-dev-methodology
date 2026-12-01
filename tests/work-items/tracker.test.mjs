import assert from "node:assert/strict";
import test from "node:test";
import { createFakeTransport } from "./lib/fake-transport.mjs";
import { load } from "./lib/load.mjs";

const { githubIssues, createGithubIssues } = await load("providers/github/work-items.mjs");
const { checkProvider, WORK_ITEM_METHODS } = await load("core/ports.mjs");
const { buildContext } = await load("bootstrap.mjs");
const identity = { host: "github.com", owner: "o", repo: "r" };
const upstream = () => ({ viewer() {}, repoPolicy() {}, fork() {}, push() {}, createPull() {}, createIssue() {}, search() {} });
const resolutionOf = (kind) => ({ profile: "flow", identity, tracker: { kind }, facts: {} });

function contextFor(kind, transport) {
  const registry = [{ ...githubIssues, create: (options) => githubIssues.create({ ...options, transport }) }];
  return buildContext({ resolution: resolutionOf(kind), registry, upstreamFactory: upstream });
}

test("the tracker provider holds the four work-item methods and only the extra members are unknown to the port", () => {
  const provider = createGithubIssues({ identity, transport: createFakeTransport() });
  for (const name of WORK_ITEM_METHODS) assert.equal(typeof provider.workItems[name], "function", name);
  const problems = checkProvider(provider);
  assert.ok(problems.every((problem) => /is not a known member$/.test(problem)), problems.join("; "));
  assert.deepEqual(checkProvider({ ...provider, workItems: Object.fromEntries(WORK_ITEM_METHODS.map((name) => [name, provider.workItems[name]])) }), []);
});

test("the GitHub tracker gets the store and every other tracker gets none and no call", async () => {
  const transport = createFakeTransport();
  const github = contextFor("github", transport);
  assert.equal(typeof github.workItems.syncPlan, "function");
  assert.deepEqual(github.requires(["work-items"]), { active: true });
  for (const kind of ["none", "other", undefined]) {
    const quiet = contextFor(kind, transport);
    assert.equal(quiet.workItems, null);
    assert.equal(quiet.requires(["work-items"]).active, false);
  }
  assert.deepEqual(transport.calls, []);
});

test("a claim resolves the viewer login when none was given", async () => {
  const transport = createFakeTransport();
  const store = createGithubIssues({ identity, transport }).workItems;
  await store.create({ title: "t", body: "" });
  assert.equal((await store.claim(1)).ok, true);
  const write = transport.calls.find((call) => call.name === "POST repos/o/r/issues/1/assignees");
  assert.deepEqual(write.options, { body: { assignees: ["me"] } });
});
