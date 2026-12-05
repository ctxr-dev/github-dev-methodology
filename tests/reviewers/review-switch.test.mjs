import assert from "node:assert/strict";
import { test } from "node:test";
import * as request from "../../plugins/calmer/skills/calmer/scripts/commands/pr-request-reviews.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { person, requestedRow, snapshotOf } from "./lib/snapshots.mjs";

const identity = { host: "github.com", owner: "o", repo: "r" };
const dana = { dana: { kind: "human", who: "dana", id: "id-dana", when: "always", rules: {} } };
const REVIEW_OFF_LINE = "review requests are off (review.enabled is false)";

function world(config) {
  const provider = createFakeProvider();
  const asked = [];
  let reads = 0;
  provider.changeHost.snapshot = async () => {
    reads += 1;
    return asked.length > 0 ? snapshotOf({ requested: [requestedRow(person("dana"))] }) : snapshotOf();
  };
  provider.changeHost.requestReviews = async (ref, wanted) => {
    asked.push(wanted);
    return {};
  };
  const values = { "review.reviewers": dana, ...config };
  const ctx = { changeHost: provider.changeHost, identity, runtime: { config: (key) => values[key] }, sleep: async () => {}, random: () => 0.5 };
  return { ctx, asked, reads: () => reads, provider };
}

test("with review.enabled false the command exits 0, says that review is off and makes no provider call", async () => {
  for (const args of [["7"], ["7", "--ready"], ["7", "--dry-run"]]) {
    const w = world({ "review.enabled": false });
    const result = await request.run(args, w.ctx);
    assert.deepEqual([result.exit, result.lines], [0, [REVIEW_OFF_LINE]], args.join(" "));
    assert.deepEqual([w.asked, w.reads(), w.provider.calls.length], [[], 0, 0], args.join(" "));
  }
});

test("with review.enabled false a reviewer map that would not load does not fail the command", async () => {
  const w = world({ "review.enabled": false, "review.reviewers": { dana: { kind: "human", who: "dana", when: "sometimes", rules: {} } } });
  const result = await request.run(["7"], w.ctx);
  assert.deepEqual([result.exit, result.lines], [0, [REVIEW_OFF_LINE]]);
});

test("with review.enabled true the same command asks the configured reviewer", async () => {
  const w = world({ "review.enabled": true });
  const result = await request.run(["7"], w.ctx);
  assert.equal(result.exit, 0);
  assert.equal(w.asked.length, 1);
  assert.notDeepEqual(result.lines, [REVIEW_OFF_LINE]);
});
