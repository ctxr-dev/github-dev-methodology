import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { ASSETS_DIR } from "../../plugins/calmer/skills/calmer/scripts/core/config/context.mjs";
import { loadRegistry } from "../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { schemaOf } from "../../plugins/calmer/skills/calmer/scripts/core/registry/rows.mjs";

const rows = () => loadRegistry(join(ASSETS_DIR, "registry")).rows;
const rowOf = (id) => rows().get(id);

test("review.enabled is the switch of Calmer's own review requests: a boolean that is off by default and yields to your rule", () => {
  const row = rowOf("review.enabled");
  assert.deepEqual([row.type, row.default, row.yield, row.category, row.requires], ["boolean", false, false, "review", ["change-host"]]);
  assert.deepEqual(row.layers, ["global", "org", "repo"]);
  const accepts = schemaOf(row.type);
  assert.deepEqual([accepts(true), accepts(false), accepts("on").length > 0], [[], [], true]);
});

test("wip.review_queue is a whole number of waiting pull requests or the word off, and it starts at 5", () => {
  const row = rowOf("wip.review_queue");
  assert.deepEqual([row.default, row.yield, row.category, row.requires], [5, null, "review", ["change-host"]]);
  assert.deepEqual(row.layers, ["global", "org", "repo"]);
  const accepts = schemaOf(row.type);
  for (const value of [1, 5, 40, "off"]) assert.deepEqual(accepts(value), [], String(value));
  for (const value of [0, -1, 2.5, "7", "none", false, null]) assert.notDeepEqual(accepts(value), [], String(value));
});

test("both rows are owned by the review people file, so one change holds the review switch and the review limit", () => {
  for (const id of ["review.enabled", "review.reviewers", "wip.review_queue"]) assert.equal(rowOf(id).category, "review", id);
});
