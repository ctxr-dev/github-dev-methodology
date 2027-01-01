import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { loadCopy } from "../../plugins/calmer/skills/calmer/scripts/core/drift/copy.mjs";
import { markNoticed, pendingNotice } from "../../plugins/calmer/skills/calmer/scripts/core/drift/notice.mjs";
import { applyResults, emptyState, setStatus } from "../../plugins/calmer/skills/calmer/scripts/core/drift/state.mjs";
import { SKILL_DIR } from "../seams/lib/tmp.mjs";
import { NOW, broken, later, passing, row } from "./lib/rows.mjs";

const copy = loadCopy(join(SKILL_DIR, "assets", "drift-copy"));
const apiOptions = row({ id: "gh.api-options" });
const version = passing(row({ id: "gh.version", lock: false }), "2.110.0");
const GROUP = "gh@2.110.0";

function openAndNoticed() {
  const state = emptyState();
  applyResults(state, [version, broken(apiOptions)], NOW);
  markNoticed(state, GROUP, later(1));
  return state;
}

test("a group that resolves and then breaks again is announced again", () => {
  const state = openAndNoticed();
  assert.equal(pendingNotice(state, [apiOptions], copy, later(1)), null);
  applyResults(state, [version, passing(apiOptions)], later(2));
  applyResults(state, [version, broken(apiOptions)], later(3));
  assert.equal(state.groups[GROUP].status, "open");
  assert.equal(pendingNotice(state, [apiOptions], copy, later(4))?.group.id, GROUP);
});

test("a dismissed group that resolves and breaks again is announced again and no longer reads as dismissed", () => {
  const state = openAndNoticed();
  setStatus(state, GROUP, "dismissed", later(2));
  applyResults(state, [version, passing(apiOptions)], later(3));
  applyResults(state, [version, broken(apiOptions)], later(4));
  assert.equal(state.groups[GROUP].status, "open");
  assert.equal(state.groups[GROUP].dismissed_at ?? null, null);
  assert.equal(pendingNotice(state, [apiOptions], copy, later(5))?.group.id, GROUP);
});

test("a group that stays open is announced once", () => {
  const state = openAndNoticed();
  applyResults(state, [version, broken(apiOptions)], later(2));
  assert.equal(pendingNotice(state, [apiOptions], copy, later(3)), null);
});
