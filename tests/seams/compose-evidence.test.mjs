import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { dirname } from "node:path";
import { test } from "node:test";
import { runtimeOf } from "../../plugins/calmer/skills/calmer/scripts/core/worktrees/runtime.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { composeWorld, layerOf } from "./lib/compose-world.mjs";

const pullLookups = (fake) => fake.calls().filter((call) => call.graphql?.operation === "PullsOfBranch");

const hostEntry = (seen) => ({
  id: "fake-github", hosts: ["github.com"], trackerKinds: ["github"], hostBound: true,
  guardPatterns: () => [],
  create: () => {
    seen.provider = createFakeProvider();
    return seen.provider;
  },
});

test("the production context hands the worktree commands the pull lookup of the real change host", async (t) => {
  const w = composeWorld(t);
  const ctx = await w.context();
  assert.equal(typeof ctx.evidence.pullFor, "function");
  await ctx.evidence.pullFor({ branch: "feat/x" }).catch(() => null);
  assert.equal(pullLookups(w.fake).length, 1);
  assert.deepEqual(pullLookups(w.fake)[0].graphql.variables, { owner: "acme", name: "widgets", branch: "feat/x" });
});

test("the worktree runtime carries that evidence, so adopt, cleanup and work read pull facts in production", async (t) => {
  const ctx = await composeWorld(t).context();
  assert.equal(typeof runtimeOf(ctx).runtime.evidence.pullFor, "function");
});

test("pullFor is forwarded to the change host of the registry", async (t) => {
  const seen = {};
  const ctx = await composeWorld(t, { registry: Object.freeze([hostEntry(seen)]) }).context();
  assert.equal(await ctx.evidence.pullFor({ branch: "feat/x" }), null);
  assert.deepEqual(seen.provider.calls.map((call) => call.name), ["changeHost.pullFor"]);
});

test("with no change host pullFor finds nothing and reads no layer until it is called", async (t) => {
  const w = composeWorld(t, { layer: layerOf({ profile: "branches-only" }) });
  assert.equal(await (await w.context()).evidence.pullFor({ branch: "feat/x" }), null);
  w.fake.assertNoCalls();
  const corrupt = composeWorld(t, { layerText: "{ not json" });
  const ctx = await corrupt.context();
  assert.equal(typeof runtimeOf(ctx).runtime.evidence.pullFor, "function");
  assert.deepEqual(readdirSync(dirname(corrupt.layerPath)), ["config.json"]);
  await assert.rejects(ctx.evidence.pullFor({ branch: "feat/x" }), /is not valid JSON and was moved to/);
});

test("openPullsOfMine is forwarded to the change host of the registry, so list fills the remote-only rows in production", async (t) => {
  const seen = {};
  const ctx = await composeWorld(t, { registry: Object.freeze([hostEntry(seen)]) }).context();
  assert.equal(typeof ctx.evidence.openPullsOfMine, "function");
  assert.deepEqual(await ctx.evidence.openPullsOfMine(), []);
  assert.deepEqual(seen.provider.calls.map((call) => call.name), ["changeHost.openPullsOfMine"]);
});

test("the worktree runtime carries the own-pull lookup, and with no change host it finds nothing and reads no layer", async (t) => {
  const w = composeWorld(t, { layer: layerOf({ profile: "branches-only" }) });
  const ctx = await w.context();
  assert.equal(typeof runtimeOf(ctx).runtime.evidence.openPullsOfMine, "function");
  assert.deepEqual(await ctx.evidence.openPullsOfMine(), []);
  w.fake.assertNoCalls();
});
