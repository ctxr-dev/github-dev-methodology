import assert from "node:assert/strict";
import { test } from "node:test";
import { ok } from "../scenarios/lib/cli.mjs";
import { writeNames } from "./lib/calls.mjs";
import { commitFix, enter, startFix } from "./lib/flow.mjs";
import { watchRepo, watchUpstream } from "./lib/footprint.mjs";
import { assertStopped, sendUntilStop } from "./lib/stops.mjs";
import { FORK_SLUG, createContribWorld } from "./lib/world.mjs";

const OWN = Object.freeze({ admin: true, maintain: true, push: true, triage: true, pull: true });
const NOT_A_FORK = Object.freeze({ slug: FORK_SLUG, record: { private: false, fork: false, permissions: OWN } });

test("a fork name taken by a repository that is not a fork refuses the send and pushes nothing", async (t) => {
  const c = await createContribWorld(t, { otherRepos: [NOT_A_FORK] });
  const userRepo = watchRepo(c.user.dir);
  const upstream = watchUpstream(c.world, c.upstream.bare);
  ok(enter(c, "no"), "the entry");
  startFix(c);
  commitFix(c);

  const stop = sendUntilStop(c);
  const output = assertStopped(c, stop, { secrets: [], what: "a taken fork name" });
  assert.match(output, new RegExp(FORK_SLUG.replace(/[/.]/g, "\\$&")), "the refusal does not name the repository that holds the fork name");
  assert.deepEqual(writeNames(c.world), [], "the refusal came after a write");
  upstream.assertUntouched();
  userRepo.assertUntouched();
});
