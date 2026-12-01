import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { dirname } from "node:path";
import { test } from "node:test";
import { UNAVAILABLE_UPSTREAM, unavailableUpstream } from "../../plugins/calmer/skills/calmer/scripts/bootstrap.mjs";
import { UPSTREAM_METHODS, checkUpstream } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { IDENTITY, SOLO, composeWorld, layerOf } from "./lib/compose-world.mjs";

const COMPOSED = ["resolution", "profile", "config", "changeHost", "workItems", "providerOff", "probes", "requires"];
const snapshotCalls = (fake) => fake.calls().filter((call) => call.graphql?.operation === "Snapshot");
const movedAside = (w) => readdirSync(dirname(w.layerPath)).filter((name) => name !== "config.json");

test("an active repository gets the identity, the profile, the tracker, the change host, the work items, the clients and the upstream", async (t) => {
  const w = composeWorld(t);
  const ctx = await w.context();
  assert.deepEqual(ctx.identity, IDENTITY);
  assert.equal(ctx.profile, "solo");
  assert.deepEqual(ctx.resolution.tracker, { kind: "github" });
  for (const method of ["snapshot", "merge", "requestReviews", "queue", "refUrl"]) assert.equal(typeof ctx.changeHost[method], "function", method);
  for (const method of ["get", "list", "create", "claim"]) assert.equal(typeof ctx.workItems[method], "function", method);
  assert.deepEqual([...ctx.clients.keys()].sort(), ["claude", "codex", "omp"]);
  assert.equal(ctx.client, null);
  assert.equal(ctx.cwd, w.repo);
  assert.equal(ctx.env, w.env);
  assert.equal(ctx.accountHome, w.account);
  assert.deepEqual(ctx.requires(["change-host", "work-items"]), { active: true });
  assert.deepEqual(checkUpstream(ctx.upstream), []);
  assert.equal(ctx.providerOff, null);
  assert.deepEqual(ctx.facts, {});
  assert.equal(ctx.contextPack, null);
  w.fake.assertNoCalls();
});

test("the effective config holds every registry key, resolved with the profile and the capabilities that were built", async (t) => {
  const w = composeWorld(t, { layer: layerOf({ profile: "solo", "permissions.merge": "never" }) });
  const ctx = await w.context();
  assert.equal(ctx.config.profile, "solo");
  assert.deepEqual(ctx.config["provider.github.hosts"], ["github.com"]);
  assert.equal(ctx.config["permissions.merge"], "never");
  assert.equal(ctx.config.active, true);
  assert.equal(Object.isFrozen(ctx.config), true);
});

test("the tracker follows the profile until a layer names one, and a layer wins", async (t) => {
  const derived = await composeWorld(t, { layer: layerOf({ profile: "solo" }) }).context();
  assert.deepEqual(derived.resolution.tracker, { kind: "github" });
  assert.equal(typeof derived.workItems.list, "function");
  const prOnly = await composeWorld(t, { layer: layerOf({ profile: "pr-only" }) }).context();
  assert.deepEqual(prOnly.resolution.tracker, { kind: "other" });
  assert.equal(typeof prOnly.changeHost.snapshot, "function");
  assert.equal(prOnly.workItems, null);
  const named = await composeWorld(t, { layer: layerOf({ profile: "solo", "tracker.kind": "other" }) }).context();
  assert.deepEqual(named.resolution.tracker, { kind: "other" });
  assert.equal(named.workItems, null);
});

test("outside a repository the context has no identity and no provider, and makes no gh call", async (t) => {
  const w = composeWorld(t);
  const ctx = await w.context(w.plain);
  assert.equal(ctx.identity, null);
  assert.equal(ctx.changeHost, null);
  assert.equal(ctx.workItems, null);
  assert.equal(ctx.profile, "branches-only");
  assert.equal(ctx.providerOff, null);
  assert.deepEqual(checkUpstream(ctx.upstream), []);
  assert.deepEqual(ctx.requires(["change-host"]), { active: false, inert: true, reason: "needs change-host" });
  assert.equal(ctx.config["permissions.merge"], "ask");
  w.fake.assertNoCalls();
});

test("a repository that is not set up, with no layer or with active false, is silent: branches-only and no provider", async (t) => {
  for (const layer of [null, layerOf({ profile: "solo" }, false)]) {
    const w = composeWorld(t, { layer });
    const ctx = await w.context();
    assert.deepEqual(ctx.identity, IDENTITY);
    assert.equal(ctx.profile, "branches-only");
    assert.equal(ctx.changeHost, null);
    assert.equal(ctx.workItems, null);
    assert.equal(ctx.providerOff, null);
    w.fake.assertNoCalls();
  }
});

test("a failed identity read gives null and never throws: the tools are not recorded, the account has no home, the folder is no repository", async (t) => {
  const unrecorded = await composeWorld(t, { record: false }).context();
  assert.equal(unrecorded.identity, null);
  assert.equal(unrecorded.changeHost, null);
  const unconfigured = await composeWorld(t, { configured: false }).context();
  assert.equal(unconfigured.identity, null);
  assert.equal(unconfigured.changeHost, null);
  assert.equal(unconfigured.profile, "branches-only");
  assert.equal((await composeWorld(t).context(composeWorld(t).plain)).identity, null);
});

test("an account with no Calmer home composes the defaults and no provider", async (t) => {
  const ctx = await composeWorld(t, { configured: false }).context();
  assert.equal(ctx.config["permissions.merge"], "ask");
  assert.equal(ctx.resolution.identity, null);
});

test("the composed fields are not copied by an object spread, so a helper that rebuilds its own view from the context computes it afresh", async (t) => {
  const w = composeWorld(t);
  const ctx = await w.context();
  assert.deepEqual(Object.keys(ctx).sort(), ["args", "cwd", "env", "flags", "output"]);
  const copy = { ...ctx, home: "elsewhere" };
  for (const name of [...COMPOSED, "identity", "clients", "client", "upstream", "facts", "contextPack", "accountHome"]) assert.equal(copy[name], undefined, name);
});

test("nothing is read until a field is used: a corrupt layer is left alone by the cheap fields and moved aside by the first composed one", async (t) => {
  const w = composeWorld(t, { layerText: "{ not json" });
  const ctx = await w.context();
  assert.equal(ctx.cwd, w.repo);
  assert.equal(ctx.client, null);
  assert.deepEqual(ctx.facts, {});
  assert.deepEqual(movedAside(w), []);
  assert.deepEqual(ctx.identity, IDENTITY);
  assert.deepEqual(movedAside(w), []);
  assert.throws(() => ctx.changeHost, /not valid JSON/);
  assert.equal(movedAside(w).length, 1);
  assert.equal(existsSync(w.layerPath), false);
  for (const name of COMPOSED) assert.throws(() => ctx[name], /not valid JSON/, name);
  assert.deepEqual(ctx.identity, IDENTITY);
  assert.deepEqual([...ctx.clients.keys()].sort(), ["claude", "codex", "omp"]);
});

test("an unknown profile fails every composed field with the profile named, and the identity stays readable", async (t) => {
  const w = composeWorld(t, { layer: layerOf({ profile: "gone-flow" }) });
  const ctx = await w.context();
  assert.throws(() => ctx.changeHost, /profile gone-flow is not a built-in or custom profile/);
  assert.throws(() => ctx.config, /gone-flow/);
  assert.deepEqual(ctx.identity, IDENTITY);
  w.fake.assertNoCalls();
});

test("an unlisted host has no provider and says so", async (t) => {
  const w = composeWorld(t, { origin: "https://git.example.com/acme/widgets.git", layer: null });
  assert.equal((await w.context()).providerOff, null);
  const listed = composeWorld(t, { origin: "https://git.example.com/acme/widgets.git" });
  const scoped = await listed.context();
  assert.equal(scoped.identity.host, "git.example.com");
  assert.equal(scoped.profile, "branches-only");
});

test("a repository with no remote has a local identity and no provider", async (t) => {
  const w = composeWorld(t, { origin: null });
  const ctx = await w.context();
  assert.equal(ctx.identity.host, "local");
  assert.equal(ctx.changeHost, null);
});

test("the upstream refuses every call with one clear sentence until the contribute change supplies it", async () => {
  const upstream = unavailableUpstream();
  assert.deepEqual(checkUpstream(upstream), []);
  for (const name of UPSTREAM_METHODS) await assert.rejects(upstream[name](), (error) => error.message === UNAVAILABLE_UPSTREAM, name);
  assert.equal(Object.isFrozen(upstream), true);
});

test("calmer pr check 5 through the dispatcher reaches a real change host: the fake gh records the Snapshot call", async (t) => {
  const w = composeWorld(t);
  const run = await w.inProcess(["pr", "check", "5", "--json"]);
  const calls = snapshotCalls(w.fake);
  assert.equal(calls.length, 1, run.out + run.err);
  assert.deepEqual(calls[0].graphql.variables, { owner: "acme", name: "widgets", number: 5 });
  assert.doesNotMatch(run.out + run.err, /no change host/);
});

test("calmer merge 5 through the dispatcher reaches a real change host: the fake gh records the Snapshot call", async (t) => {
  const w = composeWorld(t);
  const run = await w.inProcess(["merge", "5", "--json"]);
  assert.equal(snapshotCalls(w.fake).length, 1, run.out + run.err);
  assert.doesNotMatch(run.out + run.err, /no change host/);
});

test("on a repository that is not set up the same commands say there is no change host and the fake gh sees nothing", async (t) => {
  const w = composeWorld(t, { layer: null });
  const merged = await w.inProcess(["merge", "5"]);
  assert.equal(merged.exit, 0);
  assert.match(merged.out, /no change host/);
  assert.match((await w.inProcess(["pr", "check", "5"])).out, /no change host/);
  w.fake.assertNoCalls();
});

test("the solo layer used by these tests is the one the tests wrote", () => {
  assert.deepEqual(SOLO.set, { profile: "solo" });
});
