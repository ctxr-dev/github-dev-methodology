import assert from "node:assert/strict";
import { test } from "node:test";
import { isFirstSeen } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/first-seen.mjs";
import { composeWorld } from "./lib/compose-world.mjs";

test("every consumer of the composed context reads the persisted head clock, not only pr watch", async (t) => {
  const world = composeWorld(t);
  const ctx = await world.context();
  assert.equal(typeof ctx.changeHost?.snapshot, "function");
  assert.equal(isFirstSeen(ctx.changeHost), true);
});
