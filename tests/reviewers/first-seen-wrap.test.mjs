import assert from "node:assert/strict";
import { test } from "node:test";
import { isFirstSeen, withFirstSeen } from "../../plugins/calmer/skills/calmer/scripts/core/reviewers/first-seen.mjs";
import { composeWorld } from "../seams/lib/compose-world.mjs";

test("a second wrap of the same host returns that host, so pr watch does not stack clocks", async (t) => {
  const world = composeWorld(t);
  const ctx = await world.context();
  const once = withFirstSeen({ ctx, changeHost: ctx.changeHost });
  assert.equal(isFirstSeen(once), true);
  assert.equal(withFirstSeen({ ctx, changeHost: once }), once);
});

test("a context without a change host keeps it null", async (t) => {
  const world = composeWorld(t);
  const ctx = await world.context();
  assert.equal(withFirstSeen({ ctx, changeHost: null }), null);
});

test("a host that is not wrapped because there is no home stays the same object", () => {
  const host = { snapshot: async () => ({}) };
  assert.equal(withFirstSeen({ ctx: {}, changeHost: host }), host);
  assert.equal(isFirstSeen(host), false);
});
