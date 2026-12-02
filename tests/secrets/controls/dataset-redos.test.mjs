import assert from "node:assert/strict";
import { test } from "node:test";
import { loadRules } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { sweepRules, timeRegex } from "../../tools/secrets/sweep.mjs";
import { SMALL } from "../core/helpers.mjs";
import { DATA_DIR } from "./helpers.mjs";

const HANG_GUARD_MS = 10_000;

test("no regex of the shipped dataset hangs on the sweep inputs", async () => {
  const { rules } = loadRules({ dir: DATA_DIR, ...SMALL });
  assert.ok(rules.length >= 60);
  const { slow } = await sweepRules(rules.map(({ id, regex, flags }) => ({ id, regex, flags })), { time: (rule) => timeRegex(rule, { limitMs: HANG_GUARD_MS }) });
  assert.deepEqual(slow.map((item) => item.id), []);
});
