import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { UPSTREAM_TARGET, checkUpstream } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";
import { IDENTITY, composeWorld, layerOf } from "./lib/compose-world.mjs";

const COMPOSED = ["resolution", "profile", "changeHost", "governance", "workItems", "providerOff", "probes", "requires"];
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
  assert.equal(typeof ctx.config, "function");
  assert.equal(typeof ctx.contextPack, "function");
  w.fake.assertNoCalls();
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
  assert.equal(ctx.config("permissions.merge"), "ask");
  assert.equal(ctx.config("active"), false);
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
    assert.equal(ctx.config("tracker.kind"), "none");
    w.fake.assertNoCalls();
  }
});

test("an identity that cannot be read is undefined and never throws, and a folder that is no repository is null", async (t) => {
  const unconfigured = await composeWorld(t, { configured: false }).context();
  assert.equal(unconfigured.identity, undefined);
  assert.equal(unconfigured.changeHost, null);
  assert.equal(unconfigured.profile, "branches-only");
  const unrecorded = await composeWorld(t, { record: false }).context();
  assert.equal(unrecorded.identity, undefined);
  const w = composeWorld(t);
  assert.equal((await w.context(w.plain)).identity, null);
  assert.deepEqual((await w.context(w.repo)).identity, IDENTITY);
});

test("a home whose git is not recorded fails the composed fields with the way out, and an account with no home composes silent", async (t) => {
  const unrecorded = await composeWorld(t, { record: false }).context();
  assert.throws(() => unrecorded.changeHost, /there is no readable record of git: run calmer doctor/);
  assert.throws(() => unrecorded.config("profile"), /run calmer doctor/);
  const unconfigured = await composeWorld(t, { configured: false }).context();
  assert.equal(unconfigured.config("permissions.merge"), "ask");
  assert.equal(unconfigured.resolution.identity, null);
});

test("the composed fields are not copied by an object spread, so a helper that rebuilds its own view from the context computes it afresh", async (t) => {
  const ctx = await composeWorld(t).context();
  assert.deepEqual(Object.keys(ctx).sort(), ["args", "cwd", "env", "flags", "output", "session"]);
  const copy = { ...ctx, home: "elsewhere" };
  for (const name of [...COMPOSED, "config", "contextPack", "identity", "clients", "client", "upstream", "facts", "accountHome"]) assert.equal(copy[name], undefined, name);
});

test("nothing is read until a field is used: a corrupt layer is left alone by the cheap fields and moved aside by the first composed one", async (t) => {
  const w = composeWorld(t, { layerText: "{ not json" });
  const ctx = await w.context();
  assert.equal(ctx.cwd, w.repo);
  assert.equal(ctx.client, null);
  assert.deepEqual(ctx.facts, {});
  assert.equal(typeof ctx.config, "function");
  assert.equal(typeof ctx.contextPack, "function");
  assert.deepEqual(movedAside(w), []);
  assert.deepEqual(ctx.identity, IDENTITY);
  assert.deepEqual(movedAside(w), []);
  assert.throws(() => ctx.changeHost, /not valid JSON/);
  assert.equal(movedAside(w).length, 1);
  assert.equal(existsSync(w.layerPath), false);
  for (const name of COMPOSED) assert.throws(() => ctx[name], /not valid JSON/, name);
  assert.throws(() => ctx.config("profile"), /not valid JSON/);
  await assert.rejects(ctx.contextPack({ key: "42" }), /not valid JSON/);
  assert.deepEqual(ctx.identity, IDENTITY);
  assert.deepEqual([...ctx.clients.keys()].sort(), ["claude", "codex", "omp"]);
});

test("an unknown profile fails every composed field with the profile named, and the identity stays readable", async (t) => {
  const w = composeWorld(t, { layer: layerOf({ profile: "gone-flow" }) });
  const ctx = await w.context();
  assert.throws(() => ctx.changeHost, /profile gone-flow is not a built-in or custom profile/);
  assert.throws(() => ctx.config("profile"), /gone-flow/);
  assert.deepEqual(ctx.identity, IDENTITY);
  w.fake.assertNoCalls();
});

test("a host that no provider lists has no change host, and the context says GitHub features are off", async (t) => {
  const host = "git.example.com";
  const w = composeWorld(t, { origin: `https://${host}/acme/widgets.git`, host, layer: layerOf({ profile: "solo", "merge.style": "rebase" }, true, host) });
  const ctx = await w.context();
  assert.equal(ctx.identity.host, host);
  assert.equal(ctx.profile, "solo");
  assert.equal(ctx.changeHost, null);
  assert.equal(ctx.providerOff, "GitHub features are off here: this project is on git.example.com");
  assert.equal(ctx.config("merge.style"), "squash");
  w.fake.assertNoCalls();
});

test("a repository with no remote has a local identity and no provider", async (t) => {
  const ctx = await composeWorld(t, { origin: null }).context();
  assert.equal(ctx.identity.host, "local");
  assert.equal(ctx.changeHost, null);
});

const CALMER = "ctxr-dev/calmer";
const calmerWorld = (t, options = {}) => composeWorld(t, { repos: ["acme/widgets", CALMER], ...options });

test("the production upstream is the Calmer repository, passes the port check and calls nothing until it is used", async (t) => {
  const w = calmerWorld(t);
  const ctx = await w.context();
  assert.equal(ctx.upstream.target, UPSTREAM_TARGET);
  assert.deepEqual(checkUpstream(ctx.upstream), []);
  assert.equal(Object.isFrozen(ctx.upstream), true);
  w.fake.assertNoCalls();
});

test("the first call of the upstream reaches github.com through a transport of its own, whatever the host of the repository", async (t) => {
  const host = "git.example.com";
  const w = calmerWorld(t, { origin: `https://${host}/acme/widgets.git`, host, layer: layerOf({ profile: "solo" }, true, host) });
  const ctx = await w.context();
  assert.equal(ctx.changeHost, null);
  assert.equal((await ctx.upstream.repoPolicy()).repo, CALMER);
  const calls = w.fake.calls();
  assert.deepEqual(calls.map((entry) => entry.graphql?.operation), ["CtRepoPolicy"]);
  assert.deepEqual(calls.filter((entry) => entry.argv.includes("--hostname")), []);
  assert.equal(existsSync(join(w.home, "state", "github.com", "meshin-dev", "ratelimit.sqlite")), true);
});

test("a repository with no origin reaches the same upstream", async (t) => {
  const w = calmerWorld(t, { origin: null });
  const ctx = await w.context();
  assert.equal(ctx.identity.host, "local");
  assert.equal((await ctx.upstream.repoPolicy()).repo, CALMER);
});

test("the text of an upstream call goes through assertSendable before it leaves", async (t) => {
  const seen = [];
  const w = calmerWorld(t, { assertSendable: async (text) => { seen.push(text); throw new Error("calmer: refused by the secrets check"); } });
  const ctx = await w.context();
  await assert.rejects(ctx.upstream.repoPolicy(), /refused by the secrets check/);
  assert.equal(seen.length > 0 && seen.every((text) => text.includes("CtRepoPolicy")), true);
  w.fake.assertNoCalls();
});

test("on a machine that is not set up the upstream refuses with the init sentence and calls nothing", async (t) => {
  const w = calmerWorld(t, { configured: false });
  const ctx = await w.context();
  await assert.rejects(ctx.upstream.viewer(), /calmer is not set up on this machine: run calmer init/);
  w.fake.assertNoCalls();
});
