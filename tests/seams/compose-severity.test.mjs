import assert from "node:assert/strict";
import { test } from "node:test";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { SOLO, composeWorld, layerOf } from "./lib/compose-world.mjs";

const capturing = (seen) => ({
  id: "fake-github", hosts: ["github.com"], trackerKinds: ["github"], hostBound: true,
  guardPatterns: () => [],
  create: (options) => {
    seen.options = options;
    return createFakeProvider();
  },
});

async function optionsGiven(t, layer) {
  const seen = {};
  const ctx = await composeWorld(t, { layer, registry: Object.freeze([capturing(seen)]) }).context();
  assert.notEqual(ctx.changeHost, null);
  return seen.options;
}

test("the production composition hands the change host the severity map of the registry, so a nit thread is not top", async (t) => {
  const { severityMap } = await optionsGiven(t, SOLO);
  assert.equal(severityMap.nit, "lower");
  assert.equal(severityMap.blocker, "top");
});

test("a severity map set in the repository layer reaches the change host", async (t) => {
  const { severityMap } = await optionsGiven(t, layerOf({ profile: "solo", "review.severity_map": { nit: "top", polish: "lower" } }));
  assert.equal(severityMap.nit, "top");
  assert.equal(severityMap.polish, "lower");
});
