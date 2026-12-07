import assert from "node:assert/strict";
import { test } from "node:test";
import { BINDING_OFF_MESSAGE } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/core-seams.mjs";
import { composeWorld } from "./lib/compose-world.mjs";

const bindingLines = (json) => json.data.checks.filter((line) => line.id === "preview-binding");

test("a shell with no client session id gets the preview-binding line from the real doctor command", async (t) => {
  const world = composeWorld(t);
  const { exit, out } = await world.inProcess(["doctor", "--json"]);
  assert.notEqual(exit, undefined);
  const found = bindingLines(JSON.parse(out));
  assert.equal(found.length, 1);
  assert.equal(found[0].level, "warn");
  assert.equal(found[0].message, BINDING_OFF_MESSAGE);
});

test("a shell that gives a client session id gets no preview-binding line", async (t) => {
  const world = composeWorld(t, { extraEnv: { CLAUDE_CODE_SESSION_ID: "11111111-2222-4333-8444-555555555555", CLAUDECODE: "1" } });
  const { out } = await world.inProcess(["doctor", "--json"]);
  assert.deepEqual(bindingLines(JSON.parse(out)), []);
});
