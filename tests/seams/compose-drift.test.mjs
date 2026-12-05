import assert from "node:assert/strict";
import { test } from "node:test";
import { productionRegistry } from "../../plugins/calmer/skills/calmer/scripts/bootstrap.mjs";
import { createGithubProvider } from "../../plugins/calmer/skills/calmer/scripts/providers/github/adapter.mjs";
import { githubRows } from "../../plugins/calmer/skills/calmer/scripts/providers/github/contracts/index.mjs";
import { composeWorld, layerOf } from "./lib/compose-world.mjs";

const GITHUB_ROW_IDS = githubRows().map((row) => row.id);

test("a project on GitHub composes the GitHub drift probes and makes no gh call", async (t) => {
  const w = composeWorld(t);
  const ctx = await w.context();
  assert.deepEqual(ctx.probes().map((found) => found.row.id), GITHUB_ROW_IDS);
  assert.ok(GITHUB_ROW_IDS.length > 0);
  for (const found of ctx.probes()) assert.equal(typeof found.run, "function");
  w.fake.assertNoCalls();
});

test("a project with no GitHub profile composes no probe", async (t) => {
  const w = composeWorld(t, { layer: layerOf({ profile: "branches-only" }) });
  const ctx = await w.context();
  assert.deepEqual(ctx.probes(), []);
  w.fake.assertNoCalls();
});

test("the production GitHub host gives its provider the drift rows and probes", async () => {
  const [host] = await productionRegistry();
  const provider = host.create({ identity: { host: "github.com", owner: "acme", repo: "widgets" }, config: {}, transport: { graphql: async () => ({}), rest: async () => ({}) } });
  assert.deepEqual(provider.contracts().map((row) => row.id), GITHUB_ROW_IDS);
  assert.deepEqual(provider.probes().map((found) => found.row.id), GITHUB_ROW_IDS);
  assert.deepEqual(createGithubProvider({ identity: { host: "github.com" }, transport: {} }).probes(), []);
});
