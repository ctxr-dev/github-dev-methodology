import assert from "node:assert/strict";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/pr-round.mjs";
import { PULL, roundWorld } from "./lib/round-world.mjs";

const lineOutcome = async (world, line) => {
  const found = await run([String(PULL), "--replies", world.repliesFile([{ thread: "T1", kind: "not_changed", line }])], { ...world.ctx });
  return { exit: found.exit, text: found.lines.join("\n") };
};

test("a reply line with an abbreviation, an ellipsis or a dotted name is one sentence", async (t) => {
  const world = roundWorld(t);
  const one = [
    "Used e.g. a map instead of a list", "Used a map, i.e. a hash table, instead of a list.", "Uses the U.S. spelling.", "Dr. Smith wrote the helper.", "Wait... the loop needs it first.",
    "Call foo.Bar() later.", "Call foo.bar.Baz() later.", "Uses ASP.NET Core.", "The api.example.Test endpoint is gone.", "Version v2.0.0 runs on Node 22.22.3 and core.mjs stays.",
  ];
  for (const line of one) {
    const found = await lineOutcome(world, line);
    assert.equal(found.exit, 0, line + "\n" + found.text);
  }
});

test("a reply line with two real sentences is refused next to an abbreviation or a dotted name", async (t) => {
  const world = roundWorld(t);
  const two = ["Used e.g. a map. Then renamed it.", "Kept it.Then renamed it.", "Used the U.S. Then renamed it.", "Kept it... Then renamed it.", "Kept it.) Then renamed it."];
  for (const line of two) {
    const found = await lineOutcome(world, line);
    assert.equal(found.exit, 1, line);
    assert.match(found.text, /one sentence/, line);
  }
});
