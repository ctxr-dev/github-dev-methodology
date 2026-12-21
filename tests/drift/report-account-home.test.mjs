import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { driftStatePath } from "../../plugins/calmer/skills/calmer/scripts/core/drift/store.mjs";
import { composeWorld } from "../seams/lib/compose-world.mjs";
import "../seams/lib/scoped-account.preload.mjs";

const ROW = "gh.version";

async function reportLine(t, homeVariable) {
  const world = composeWorld(t);
  process.env.CALMER_TEST_ACCOUNT = world.account;
  await world.inProcess(["drift", "check"]);
  const path = driftStatePath(world.home);
  const state = JSON.parse(readFileSync(path, "utf8"));
  const id = Object.keys(state.groups).find((group) => group.startsWith("gh@"));
  state.groups[id].rows[ROW].output = `error at ${world.account}/projects/private-client/secret.js:3`;
  writeFileSync(path, JSON.stringify(state));
  const saved = process.env.HOME;
  t.after(() => {
    process.env.HOME = saved;
  });
  process.env.HOME = homeVariable(world.account);
  const result = await world.inProcess(["drift", "report", id, "--json"]);
  const written = readFileSync(JSON.parse(result.out).data.path, "utf8");
  return { line: written.split("\n").find((text) => text.includes("secret.js")), account: world.account };
}

test("the drift report hides the account home path when HOME is the account home", async (t) => {
  const { line, account } = await reportLine(t, (account) => account);
  assert.ok(line.includes("~/projects/private-client/secret.js:3"), line);
  assert.ok(!line.includes(account), line);
});

test("the drift report hides the account home path when HOME points somewhere else", async (t) => {
  const { line, account } = await reportLine(t, () => "/planted/home");
  assert.ok(line.includes("~/projects/private-client/secret.js:3"), line);
  assert.ok(!line.includes(account), line);
});
