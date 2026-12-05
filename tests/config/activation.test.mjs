import assert from "node:assert/strict";
import { test } from "node:test";
import { isActive } from "../../plugins/calmer/skills/calmer/scripts/core/config/activation.mjs";
import { REPO_STAMP, layerDoc } from "./lib/world.mjs";

test("a repository is set up only when its own layer says active true", () => {
  assert.equal(isActive(undefined), false);
  assert.equal(isActive(layerDoc(REPO_STAMP, {}, { active: false })), false);
  assert.equal(isActive(layerDoc(REPO_STAMP, {}, { active: true })), true);
  assert.equal(isActive(layerDoc(REPO_STAMP, {})), false);
});
