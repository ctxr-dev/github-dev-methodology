import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { createFakeStore, memoryLedger, planOf } from "./lib/fake-store.mjs";
import { manifestDir, tempDir } from "./lib/files.mjs";
import { SKILL, load } from "./lib/load.mjs";

const { syncPlan } = await load("providers/github/plan-sync.mjs");
const { parseManifest } = await load("core/acceptance/plan-manifest.mjs");
const { createFsAtomic, loadSinks } = await load("core/fs-atomic.mjs");
const { withTools } = await load("providers/github/work-items.mjs");
const plan = await load("commands/plan.mjs");
const { loadRegistry } = await load("core/registry/load.mjs");

const item = (key, extra = {}) => ({ key, title: `Title ${key}`, ...extra });
const manifestOf = (items) => parseManifest(JSON.stringify(planOf(items)), tempDir());
const sync = (store, items, epicMarker) => syncPlan({ store, manifest: manifestOf(items), ledger: memoryLedger(), pace: async () => {}, ...(epicMarker === undefined ? {} : { epicMarker }) });
const identity = { host: "github.com", owner: "o", repo: "r" };
const atomic = () => createFsAtomic({ sinks: loadSinks(join(SKILL, "assets", "sinks")), masker: { mask: async (text) => text } });
const commandCtx = (store, marker) => ({ workItems: withTools(store), identity, runtime: { home: tempDir("wi-home-"), atomic: atomic() }, ...(marker === undefined ? {} : { config: (key) => (key === "plan.epic_marker" ? marker : undefined) }) });

test("the marker label gives an epic the type:epic label when the owner has no Epic type", async () => {
  const store = createFakeStore({ types: ["Task"] });
  assert.equal((await sync(store, [item("E", { type: "Epic" })], "label")).exit, 0);
  assert.deepEqual(store.issues[0].labels, ["type:epic"]);
  assert.equal(store.issues[0].input.issueTypeId, undefined);
});

test("with no marker given the label is used, as before", async () => {
  const store = createFakeStore({ types: ["Task"] });
  assert.equal((await sync(store, [item("E", { type: "Epic" })])).exit, 0);
  assert.deepEqual(store.issues[0].labels, ["type:epic"]);
});

test("the marker type refuses the plan before any create when the owner has no Epic type, even though the label exists", async () => {
  const store = createFakeStore({ types: ["Task"], labels: ["type:epic"] });
  const result = await sync(store, [item("E", { type: "Epic" }), item("A", { type: "Task", parent: "E" })], "type");
  assert.equal(result.exit, 1);
  assert.match(result.lines.join("\n"), /E: Epic is not an issue type here, and plan\.epic_marker is "type"/);
  assert.match(result.lines.join("\n"), /organization owner adds the type in GitHub's settings/);
  assert.deepEqual(store.issues, []);
});

test("the marker type uses the native type when the owner has it, and adds no label", async () => {
  const store = createFakeStore({ types: ["Epic", "Task"], labels: ["type:epic"] });
  assert.equal((await sync(store, [item("E", { type: "Epic" })], "type")).exit, 0);
  assert.equal(store.issues[0].input.issueTypeId !== undefined, true);
  assert.deepEqual(store.issues[0].labels, []);
});

test("the marker type is about epics only: another type without a native type still falls back to its label", async () => {
  const store = createFakeStore({ types: ["Epic"], labels: ["type:task"] });
  assert.equal((await sync(store, [item("E", { type: "Epic" }), item("A", { type: "Task", parent: "E" })], "type")).exit, 0);
  assert.deepEqual(store.issues[1].labels, ["type:task"]);
  const missing = createFakeStore({ types: ["Epic"], labels: [] });
  const refused = await sync(missing, [item("A", { type: "Task" })], "type");
  assert.equal(refused.exit, 1);
  assert.match(refused.lines.join("\n"), /the label type:task does not exist/);
});

test("the plan command reads plan.epic_marker from the configuration and defaults to the label", async () => {
  const { path } = manifestDir(planOf([item("EPIC", { type: "Epic" })]));
  const typeOnly = createFakeStore({ types: ["Task"] });
  const refused = await plan.run(["sync", path], commandCtx(typeOnly, "type"));
  assert.equal(refused.exit, 1);
  assert.deepEqual(typeOnly.issues, []);
  const fallback = createFakeStore({ types: ["Task"] });
  assert.equal((await plan.run(["sync", path], commandCtx(fallback))).exit, 0);
  assert.deepEqual(fallback.issues[0].labels, ["type:epic"]);
  const labelled = createFakeStore({ types: ["Task"] });
  assert.equal((await plan.run(["sync", path], commandCtx(labelled, "label"))).exit, 0);
});

test("the row plan.epic_marker lists the option ids of init question Q1.2 and defaults to the marked one", () => {
  const row = loadRegistry(join(SKILL, "assets", "registry")).rows.get("plan.epic_marker");
  const question = JSON.parse(readFileSync(join(SKILL, "assets", "registry", "copy", "q1-work-split.json"), "utf8"))["Q1.2"];
  assert.deepEqual(row.type.enum, question.options.map((option) => option.id).filter((id) => id !== "inherit"));
  assert.equal(row.default, question.options.find((option) => option.default === true).id);
  assert.deepEqual([row.category, row.requires, row.layers, row.yield, row.copy], ["work-structure", ["work-items"], ["global", "org", "repo"], null, null]);
});
