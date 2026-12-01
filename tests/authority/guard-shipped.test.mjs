import assert from "node:assert/strict";
import { test } from "node:test";
import { checkGuardData } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-data.mjs";
import { shippedGuardData } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-shipped.mjs";

test("the shipped guard data loads once and passes its own checks", () => {
  const data = shippedGuardData();
  assert.equal(shippedGuardData(), data);
  assert.deepEqual(checkGuardData(data), []);
  assert.deepEqual(data.hookSwitches.calmerWords, ["CALMER_GUARD", "CALMER_SECRETS", "CALMER_HOME"]);
});
