import assert from "node:assert/strict";
import { test } from "node:test";
import { ok } from "../scenarios/lib/cli.mjs";
import { callsTo, writeNames } from "./lib/calls.mjs";
import { assertHomeBeforeYes, watchRepo } from "./lib/footprint.mjs";
import { enter } from "./lib/flow.mjs";
import { createContribWorld } from "./lib/world.mjs";

for (const answer of ["yes", "unsure"]) {
  test(`the security answer ${answer} gives the private report page and no search and no write`, async (t) => {
    const c = await createContribWorld(t);
    const userRepo = watchRepo(c.user.dir);
    const result = ok(enter(c, answer), `the entry with the answer ${answer}`);
    assert.match(result.stdout, /security\/advisories\/new/);
    assert.deepEqual(writeNames(c.world), []);
    assert.deepEqual(callsTo(c.world, /^\/search\//).map((call) => call.path), [], "a search ran after a security answer");
    assertHomeBeforeYes(c.world.home);
    userRepo.assertUntouched();
  });
}

test("without an answer the entry asks the safety question and stops there", async (t) => {
  const c = await createContribWorld(t);
  const userRepo = watchRepo(c.user.dir);
  const result = ok(enter(c, null), "the entry without an answer");
  assert.match(result.stdout, /get around a lock or leak a secret/);
  assert.deepEqual(writeNames(c.world), []);
  assert.deepEqual(callsTo(c.world, /^\/search\//).map((call) => call.path), []);
  assertHomeBeforeYes(c.world.home);
  userRepo.assertUntouched();
});
