import assert from "node:assert/strict";
import { test } from "node:test";
import { calmer } from "./lib/dispatch.mjs";
import { REPO, world } from "./lib/flow.mjs";
import { ghReads } from "./lib/gh-reads.mjs";
import { REVIEWS_ON } from "./lib/reviews.mjs";

const KNOWN = { "users/dana-lead": "NODE_dana", "orgs/acme/teams/security": "NODE_security" };

test("through the dispatcher the request transport gives the node id that is stored with who, and a name it does not know is stored without one", async (t) => {
  const w = world(t, { identity: REPO });
  const { transport, calls } = ghReads(KNOWN);
  assert.equal((await calmer(w, ["init", "--layer", "global", "--answers", w.answer(["Q1.1", "pr-only"])], { transport })).exit, 0);
  assert.equal((await calmer(w, ["init", ...REVIEWS_ON], { transport })).exit, 0);
  const answers = w.answer(["Q4.2", "people"], ["Q4.4", undefined, "dana-lead, ghost"], ["Q4.6.1", "yes"], ["Q4.3", "team"], ["Q4.4", undefined, "acme/security"]);
  const result = await calmer(w, ["init", "--answers", answers], { transport });
  assert.equal(result.exit, 0);
  assert.deepEqual(w.layer("repo").set["review.reviewers"], {
    "dana-lead": { kind: "human", who: "dana-lead", id: "NODE_dana", when: "always" },
    ghost: { kind: "human", who: "ghost", when: "always" },
    "acme/security": { kind: "team", who: "acme/security", id: "NODE_security", when: "always" },
  });
  assert.match(result.out, /reviewer "ghost" has no id, so it is unavailable/);
  assert.doesNotMatch(result.out, /reviewer "dana-lead" has no id/);
  assert.deepEqual(calls, [["GET", "users/dana-lead"], ["GET", "users/ghost"], ["GET", "orgs/acme/teams/security"]]);
});

test("through the dispatcher a refused reviewer answer reads nothing and writes nothing", async (t) => {
  const w = world(t, { identity: REPO });
  const { transport, calls } = ghReads(KNOWN);
  await calmer(w, ["init", "--layer", "global", "--answers", w.answer(["Q1.1", "pr-only"])], { transport });
  await calmer(w, ["init", ...REVIEWS_ON], { transport });
  const result = await calmer(w, ["init", "--answers", w.answer(["Q4.2", "people"], ["Q4.4", undefined, "acme/dana"]), "--json"], { transport });
  assert.equal(result.exit, 2);
  assert.equal(JSON.parse(result.out).ok, false);
  assert.equal(w.layer("repo"), undefined);
  assert.deepEqual(calls, []);
});
