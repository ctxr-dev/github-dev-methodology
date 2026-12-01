import assert from "node:assert/strict";
import { test } from "node:test";
import { loadRules } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { sweepRules } from "../../tools/secrets/sweep.mjs";
import { SMALL } from "../core/helpers.mjs";
import { DATA_DIR } from "./helpers.mjs";

test("no regex of the shipped dataset hangs on the sweep inputs", async () => {
  const { rules } = loadRules({ dir: DATA_DIR, ...SMALL });
  assert.ok(rules.length >= 60);
  const { slow } = await sweepRules(rules.map(({ id, regex, flags }) => ({ id, regex, flags })));
  assert.deepEqual(slow.map((item) => item.id), []);
});
