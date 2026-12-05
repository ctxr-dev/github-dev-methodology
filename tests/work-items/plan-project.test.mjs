import assert from "node:assert/strict";
import test from "node:test";
import { createFakeStore, memoryLedger, planOf } from "./lib/fake-store.mjs";
import { createFakeTransport } from "./lib/fake-transport.mjs";
import { tempDir } from "./lib/files.mjs";
import { load } from "./lib/load.mjs";

const { syncPlan } = await load("providers/github/plan-sync.mjs");
const { parseManifest, ManifestError } = await load("core/acceptance/plan-manifest.mjs");
const provider = await load("providers/github/work-items.mjs");
const projects = await load("providers/github/project-items.mjs");

const ADDRESS = "https://github.com/orgs/o/projects/7";
const identity = { host: "github.com", owner: "o", repo: "r" };
const STATUS = [{ id: "o1", name: "Backlog" }, { id: "o2", name: "Ready" }];
const SPRINTS = [{ id: "it1", title: "Sprint 1" }, { id: "it2", title: "Sprint 2" }];
const PROJECT = {
  id: "P1",
  fields: [
    { id: "PF1", name: "Status", dataType: "SINGLE_SELECT", options: STATUS },
    { id: "PF2", name: "Iteration", dataType: "ITERATION", iterations: SPRINTS },
    { id: "PF3", name: "Points", dataType: "NUMBER" },
  ],
};
const RAW_PROJECT = {
  id: "P1",
  fields: [
    { __typename: "ProjectV2SingleSelectField", id: "PF1", name: "Status", dataType: "SINGLE_SELECT", options: STATUS },
    { __typename: "ProjectV2IterationField", id: "PF2", name: "Iteration", dataType: "ITERATION", configuration: { iterations: SPRINTS, completedIterations: [] } },
    { __typename: "ProjectV2Field", id: "PF3", name: "Points", dataType: "NUMBER" },
  ],
};
const item = (key, extra = {}) => ({ key, title: `Title ${key}`, ...extra });
const parse = (items, extra = {}) => parseManifest(JSON.stringify(planOf(items, extra)), tempDir());
const manifestOf = (items, extra = {}) => parse(items, { project_url: ADDRESS, ...extra });
const plan = () => [item("EPIC", { type: "Epic" }), item("A", { parent: "EPIC", type: "Task", project_fields: { Iteration: "Sprint 2", Status: "Ready", Points: 3 } })];
const sync = (store, manifest, options = {}) => syncPlan({ store, manifest, ledger: options.ledger ?? memoryLedger(), pace: async () => {}, ...options });
const refused = (body, pattern) => assert.throws(body, (error) => error instanceof ManifestError && pattern.test(error.message));

test("a manifest names its project and gives each item project fields", () => {
  const manifest = manifestOf(plan());
  assert.deepEqual({ ...manifest.project }, { org: true, owner: "o", number: 7, url: ADDRESS });
  assert.deepEqual([...manifest.items[1].projectFields], [["Iteration", "Sprint 2"], ["Status", "Ready"], ["Points", 3]]);
  assert.equal(parse([item("A")]).project, null);
});

test("project fields without a project address are refused", () => {
  refused(() => parse([item("A", { project_fields: { Status: "Ready" } })]), /A: project_fields needs project_url/);
});

test("an address that is not a project and a value that is not text or a number are refused", () => {
  refused(() => manifestOf([item("A")], { project_url: "https://github.com/o/r/issues/1" }), /project_url must be the address of a GitHub project/);
  refused(() => manifestOf([item("A", { project_fields: { Status: ["Ready"] } })]), /project_fields/);
});

test("a created issue joins the project in the create call and gets its iteration, status and points", async () => {
  const store = createFakeStore({ project: PROJECT });
  const result = await sync(store, manifestOf(plan()));
  assert.equal(result.exit, 0);
  assert.deepEqual(store.issues.map((issue) => issue.input.projectV2Ids), [["P1"], ["P1"]]);
  assert.equal(store.calls.includes("addToProject"), false);
  assert.deepEqual(store.projectWrites.map(({ fieldId, value }) => [fieldId, value]), [["PF2", { iterationId: "it2" }], ["PF1", { singleSelectOptionId: "o2" }], ["PF3", { number: 3 }]]);
  assert.deepEqual([...(await store.projectItem({ number: 2 })).values], [["Iteration", "Sprint 2"], ["Status", "Ready"], ["Points", "3"]]);
});

test("an issue kept from an earlier run joins the project with addProjectV2ItemById", async () => {
  const store = createFakeStore({ project: PROJECT });
  const ledger = memoryLedger();
  await sync(store, parse(plan().map(({ project_fields: _dropped, ...rest }) => rest)), { ledger });
  const result = await sync(store, manifestOf(plan()), { ledger });
  assert.equal(result.exit, 0);
  assert.deepEqual(store.projectWrites.filter((write) => write.op === "add").map((write) => write.contentId), ["I_1", "I_2"]);
  assert.equal((await store.projectItem({ number: 2 })).values.get("Iteration"), "Sprint 2");
});

test("a rerun writes nothing to the project", async () => {
  const store = createFakeStore({ project: PROJECT });
  const ledger = memoryLedger();
  const manifest = manifestOf(plan());
  await sync(store, manifest, { ledger });
  const writes = store.projectWrites.length;
  const again = await sync(store, manifest, { ledger });
  assert.equal(again.exit, 0);
  assert.equal(store.projectWrites.length, writes);
});

test("an iteration or a field the project lacks is refused before any create", async () => {
  const store = createFakeStore({ project: PROJECT });
  const missing = await sync(store, manifestOf([item("A", { project_fields: { Iteration: "Sprint 9", Velocity: 3 } })]));
  assert.equal(missing.exit, 1);
  assert.match(missing.lines[0], /refused: A: project field "Velocity" is not in the project|refused: A: project field "Iteration" has no iteration "Sprint 9": use one of Sprint 1, Sprint 2/);
  assert.equal(missing.lines.length, 2);
  assert.equal(store.calls.includes("create"), false);
});

test("a project that cannot be read is refused before any create", async () => {
  const store = createFakeStore({ project: null });
  const result = await sync(store, manifestOf(plan()));
  assert.equal(result.exit, 1);
  assert.match(result.lines[0], /refused: the project https:\/\/github.com\/orgs\/o\/projects\/7 was not found/);
  assert.equal(store.calls.includes("create"), false);
});

test("a project write that GitHub accepts but does not store is a mismatch", async () => {
  const store = createFakeStore({ project: PROJECT, dropProject: true });
  const result = await sync(store, manifestOf(plan()));
  assert.equal(result.exit, 1);
  assert.match(result.lines.join("\n"), /mismatch A #2: project field "Iteration" holds "", not "Sprint 2"/);
});

test("a dry run names the project fields and writes nothing", async () => {
  const store = createFakeStore({ project: PROJECT });
  const result = await sync(store, manifestOf(plan()), { dryRun: true });
  assert.equal(result.exit, 0);
  assert.match(result.lines.join("\n"), /would create A "Title A" under EPIC and set project fields Iteration, Status, Points/);
  assert.equal(store.calls.includes("create"), false);
  assert.equal(store.projectWrites.length, 0);
});

test("the project documents read the project, add an item, set the iteration and read the item back", async () => {
  const transport = createFakeTransport({ project: RAW_PROJECT });
  const query = (name, variables) => provider.gql(transport, name, variables);
  const created = await provider.createIssue(transport, { repositoryId: "R1", title: "t", body: "b" });
  const found = await projects.readProject(query, { owner: "o", number: 7, org: true });
  assert.deepEqual([found.id, [...found.fields.keys()]], ["P1", ["Status", "Iteration", "Points"]]);
  assert.deepEqual(found.fields.get("Iteration").iterations.map((entry) => entry.title), ["Sprint 1", "Sprint 2"]);
  assert.equal(await projects.readProjectItem(query, { owner: "o", repo: "r", number: 1, projectId: "P1" }), null);
  const itemId = await projects.addProjectItem(query, { projectId: "P1", contentId: created.id });
  await projects.setProjectField(query, { projectId: "P1", itemId, fieldId: "PF2", value: { iterationId: "it2" } });
  assert.deepEqual(transport.calls.find((call) => call.name === "AddProjectItem").variables.input, { projectId: "P1", contentId: "I_1" });
  assert.deepEqual(transport.calls.find((call) => call.name === "SetProjectField").variables.input, { projectId: "P1", itemId, fieldId: "PF2", value: { iterationId: "it2" } });
  assert.equal((await projects.readProjectItem(query, { owner: "o", repo: "r", number: 1, projectId: "P1" })).values.get("Iteration"), "Sprint 2");
});

test("plan sync through the real store creates inside the project and writes the iteration, and the provider surface stays unchanged", async () => {
  const transport = createFakeTransport({ project: RAW_PROJECT });
  const query = (name, variables) => provider.gql(transport, name, variables);
  const store = provider.createWorkItems({ transport, identity });
  const result = await store.syncPlan({ manifest: manifestOf(plan()), ledger: memoryLedger(), pace: async () => {} });
  assert.equal(result.exit, 0);
  assert.deepEqual(transport.calls.find((call) => call.name === "CreateIssue").variables.input.projectV2Ids, ["P1"]);
  const written = await projects.readProjectItem(query, { owner: "o", repo: "r", number: 2, projectId: "P1" });
  assert.deepEqual([...written.values], [["Iteration", "Sprint 2"], ["Status", "Ready"], ["Points", "3"]]);
  assert.equal("project" in store, false);
});
