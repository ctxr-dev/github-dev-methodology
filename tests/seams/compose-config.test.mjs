import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { ASSETS_DIR } from "../../plugins/calmer/skills/calmer/scripts/core/config/context.mjs";
import { loadRegistry } from "../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { runtimeOf } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/runtime.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { composeWorld, layerOf } from "./lib/compose-world.mjs";

const PERMISSION_PATH = "/repos/acme/widgets/collaborators/octo/permission";
const ISSUE = Object.freeze({ number: 42, title: "Cache the lookups", body: "## Acceptance\n\n#### Scenario: Cached\n\n- the second read is served from memory\n", author: { login: "octo", association: "none" }, parent: null, blockers: [] });
const fakeEntry = (items, seen) => ({
  id: "fake-github", hosts: ["github.com"], trackerKinds: ["github"], hostBound: true,
  guardPatterns: () => [],
  create: ({ transport }) => {
    seen.transport = transport;
    return createFakeProvider({ items: new Map(items) });
  },
});
const permissionReads = (fake) => fake.calls().filter((call) => call.method === "GET" && call.path === PERMISSION_PATH);
const workItemReads = (fake) => fake.calls().filter((call) => call.graphql?.operation === "WorkItemsReadback");

test("config is a function of a key: the layer, the profile and the default answer, and an unknown key is named", async (t) => {
  const w = composeWorld(t, { layer: layerOf({ profile: "solo", "permissions.merge": "never", "worktrees.copy_list": [".env"] }) });
  const ctx = await w.context();
  assert.equal(ctx.config("permissions.merge"), "never");
  assert.deepEqual(ctx.config("worktrees.copy_list"), [".env"]);
  assert.equal(ctx.config("merge.style"), "squash");
  assert.throws(() => ctx.config("no.such.key"), /the key no\.such\.key is not in the registry/);
});

test("the structural keys answer from the structural resolution: the tracker of the profile when no layer names one", async (t) => {
  const solo = await composeWorld(t).context();
  assert.deepEqual([solo.config("profile"), solo.config("tracker.kind"), solo.config("provider.github.hosts"), solo.config("active")], ["solo", "github", ["github.com"], true]);
  const prOnly = await composeWorld(t, { layer: layerOf({ profile: "pr-only" }) }).context();
  assert.equal(prOnly.config("tracker.kind"), "other");
  const named = await composeWorld(t, { layer: layerOf({ profile: "solo", "tracker.kind": "other" }) }).context();
  assert.equal(named.config("tracker.kind"), "other");
});

test("a key that needs a capability the provider lacks is inert and answers its default, even when a layer sets it", async (t) => {
  const prOnly = await composeWorld(t, { layer: layerOf({ profile: "pr-only", "acceptance.form": "commands", "merge.style": "rebase" }) }).context();
  assert.equal(prOnly.config("merge.style"), "rebase");
  assert.equal(prOnly.config("acceptance.form"), "scenarios-commands");
  const solo = await composeWorld(t, { layer: layerOf({ profile: "solo", "acceptance.form": "commands" }) }).context();
  assert.equal(solo.config("acceptance.form"), "commands");
  const silent = await composeWorld(t, { layer: null }).context();
  assert.equal(silent.config("merge.style"), "squash");
});

const CLIENT_ROW = Object.freeze({ id: "review.client_note", type: "string", layers: ["global", "org", "repo"], default: "off", requires: ["codex"], since: 1, category: "review", profile_derived: false, per_reviewer: false, yield: null, copy: null });
const keysWithClientRow = () => new Map([...loadRegistry(join(ASSETS_DIR, "registry")).rows, [CLIENT_ROW.id, CLIENT_ROW]]);

test("a key that requires a client id is active under that client, and inert under another client or none", async (t) => {
  const layer = layerOf({ profile: "solo", [CLIENT_ROW.id]: "on" });
  const readUnder = async (extraEnv) => (await composeWorld(t, { layer, extraEnv, keyRegistry: keysWithClientRow() }).context()).config(CLIENT_ROW.id);
  assert.equal(await readUnder({ CODEX_THREAD_ID: "thread-1" }), "on");
  assert.equal(await readUnder({ CLAUDECODE: "1" }), "off");
  assert.equal(await readUnder({}), "off");
});

test("a command that reads no key leaves a corrupt layer alone, and the key reader of the worktree runtime is the context function", async (t) => {
  const w = composeWorld(t, { layerText: "{ not json" });
  const ctx = await w.context();
  const { runtime } = runtimeOf(ctx);
  assert.equal(runtime.config, ctx.config);
  assert.equal(runtime.contextPack, ctx.contextPack);
  assert.deepEqual(readdirSync(dirname(w.layerPath)), ["config.json"]);
  assert.throws(() => runtime.config("worktrees.copy_list"), /not valid JSON/);
});

test("the context pack of an active GitHub repository reads the issue through the work items of the context", async (t) => {
  const w = composeWorld(t);
  const ctx = await w.context();
  const pack = await ctx.contextPack({ key: "42" });
  assert.deepEqual(pack, ["context for 42: issue 42 was not found"]);
  const reads = workItemReads(w.fake);
  assert.equal(reads.length, 1);
  assert.deepEqual(reads[0].graphql.variables, { owner: "acme", name: "widgets", number: 42 });
});

test("the context pack is empty where there is no GitHub tracker or no set-up repository, and nothing is sent", async (t) => {
  for (const layer of [layerOf({ profile: "pr-only" }), null]) {
    const w = composeWorld(t, { layer });
    assert.equal(await (await w.context()).contextPack({ key: "42" }), null);
    w.fake.assertNoCalls();
  }
  const w = composeWorld(t);
  assert.equal(await (await w.context(w.plain)).contextPack({ key: "42" }), null);
  w.fake.assertNoCalls();
});

test("the context pack asks the transport of the context who may write: the author permission is read through the production transport", async (t) => {
  const seen = {};
  const w = composeWorld(t, { registry: Object.freeze([fakeEntry([[42, ISSUE]], seen)]) });
  const ctx = await w.context();
  const pack = await ctx.contextPack({ key: "42" });
  assert.equal(pack.some((line) => line.includes("Cache the lookups") || line.includes("the second read is served from memory")), true, pack.join("\n"));
  assert.equal(permissionReads(w.fake).length, 1);
  assert.equal(typeof seen.transport.rest, "function");
  assert.equal(workItemReads(w.fake).length, 0);
});

test("without a provider the author of an issue is trusted by nobody and no permission is read", async (t) => {
  const w = composeWorld(t, { layer: layerOf({ profile: "solo", "tracker.kind": "other" }), registry: Object.freeze([fakeEntry([[42, ISSUE]], {})]) });
  assert.equal(await (await w.context()).contextPack({ key: "42" }), null);
  assert.equal(permissionReads(w.fake).length, 0);
});
