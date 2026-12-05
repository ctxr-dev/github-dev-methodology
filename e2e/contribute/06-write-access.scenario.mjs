import assert from "node:assert/strict";
import { test } from "node:test";
import { callsTo, writeNames } from "./lib/calls.mjs";
import { assertHomeBeforeYes, watchRepo } from "./lib/footprint.mjs";
import { enter, stoppedWith } from "./lib/flow.mjs";
import { createContribWorld } from "./lib/world.mjs";

test("a user who can write to the project is sent to calmer work and nothing is written", async (t) => {
  const c = await createContribWorld(t, { permissions: { push: true } });
  const userRepo = watchRepo(c.user.dir);
  stoppedWith(enter(c, "no"), 3, /calmer work/, "the entry of a user with write access");
  assert.deepEqual(writeNames(c.world), []);
  assert.deepEqual(callsTo(c.world, /^\/search\//).map((call) => call.path), [], "a search ran for a user with write access");
  assertHomeBeforeYes(c.world.home);
  userRepo.assertUntouched();
});
