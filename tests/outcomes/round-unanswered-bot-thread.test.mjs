import assert from "node:assert/strict";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/pr-round.mjs";
import { PULL, roundWorld } from "./lib/round-world.mjs";

const targets = (world, name) => world.provider.calls.filter((call) => call.name === "changeHost." + name).map((call) => call.args[1]);
const fixed = (thread) => ({ thread, kind: "fixed", line: "Done" });
const aboutBot = (step) => step.endsWith(" B1");

async function planned(world, list) {
  const shown = await run([String(PULL), "--replies", world.repliesFile(list)], world.ctx);
  assert.equal(shown.exit, 0, shown.lines.join("\n"));
  return shown;
}

test("R6-OU-9: an outdated bot thread that the replies file never names has no step and is not resolved", async (t) => {
  const world = roundWorld(t);
  const shown = await planned(world, [fixed("T1")]);
  assert.deepEqual(shown.data.steps.filter(aboutBot), []);
  const sent = await run([String(PULL), "--apply", shown.data.previewId], world.ctx);
  assert.equal(sent.exit, 0, sent.lines.join("\n"));
  assert.deepEqual(targets(world, "reply"), ["T1"]);
  assert.deepEqual(targets(world, "resolveThread"), []);
});

test("R6-OU-9: an outdated bot thread that the agent answered gets its reply first and then closes", async (t) => {
  const world = roundWorld(t);
  const shown = await planned(world, [fixed("T1"), fixed("B1")]);
  assert.deepEqual(shown.data.steps.filter(aboutBot), ["reply B1", "resolve B1"]);
  const sent = await run([String(PULL), "--apply", shown.data.previewId], world.ctx);
  assert.equal(sent.exit, 0, sent.lines.join("\n"));
  assert.deepEqual(targets(world, "reply"), ["T1", "B1"]);
  assert.deepEqual(targets(world, "resolveThread"), ["B1"]);
});

test("R6-OU-9: an answer of the kind not changed keeps the bot thread open as before", async (t) => {
  const world = roundWorld(t);
  const shown = await planned(world, [fixed("T1"), { thread: "B1", kind: "not_changed", line: "The file is made by a tool" }]);
  assert.deepEqual(shown.data.steps.filter(aboutBot), ["reply B1"]);
});
