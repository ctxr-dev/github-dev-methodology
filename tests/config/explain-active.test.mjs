import assert from "node:assert/strict";
import { test } from "node:test";
import { composeWorld, layerOf } from "../seams/lib/compose-world.mjs";
import "../seams/lib/scoped-account.preload.mjs";

function worldOf(t, layer) {
  const world = composeWorld(t, { layer });
  process.env.CALMER_TEST_ACCOUNT = world.account;
  return world;
}

const explainedActive = async (world, ...flags) => world.inProcess(["config", "explain", ...flags, "active"]);

test("explain of active reads the repository layer, in words and in JSON", async (t) => {
  const world = worldOf(t, layerOf({ profile: "solo" }, true));
  const words = await explainedActive(world);
  assert.match(words.out, /^active = true \(source: repo\)/m);
  const json = await world.inProcess(["config", "explain", "active", "--json"]);
  assert.deepEqual(JSON.parse(json.out).data, { key: "active", value: true, source: "repo" });
});

test("explain of active in a repository whose layer is switched off says false from the repo layer", async (t) => {
  const world = worldOf(t, layerOf({ profile: "solo" }, false));
  const words = await explainedActive(world);
  assert.match(words.out, /^active = false \(source: repo\)/m);
});

test("explain of active with no repository layer answers the built-in default", async (t) => {
  const world = worldOf(t, null);
  const words = await explainedActive(world);
  assert.match(words.out, /^active = false \(source: default\)/m);
});

test("explain of active follows config set active", async (t) => {
  const world = worldOf(t, null);
  await world.inProcess(["config", "set", "--scope", "repo", "active", "true"]);
  assert.match((await explainedActive(world)).out, /^active = true \(source: repo\)/m);
  const full = await world.inProcess(["config", "explain"]);
  assert.match(full.out, /^active = true \(source: repo\)/m);
});
