import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createFsAtomic, loadSinks } from "../../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { switchFile } from "../../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { MAX_AHEAD_MS, SwitchRefused, parseDuration, readSwitches, writeSwitch } from "../../../plugins/calmer/skills/calmer/scripts/core/switch.mjs";
import { seededMasker } from "../../seams/lib/masker.mjs";
import { SKILL_DIR, tmpDir } from "../../seams/lib/tmp.mjs";

const NOW = Date.parse("2026-12-01T10:00:00.000Z");
const HOUR = 60 * 60 * 1000;

test("a duration of exactly 24 hours is accepted in both spellings and a minute more is refused", () => {
  assert.equal(MAX_AHEAD_MS, 24 * HOUR);
  const parsed = (text) => {
    try {
      return parseDuration(text);
    } catch (error) {
      return `refused: ${error.message}`;
    }
  };
  assert.equal(parsed("24h"), 24 * HOUR);
  assert.equal(parsed("1440m"), 24 * HOUR);
  for (const over of ["1441m", "25h", "24h1m"]) assert.throws(() => parseDuration(over), SwitchRefused, over);
});

test("the writer writes an end time exactly 24 hours ahead for 24h, and the reader honours it", async (t) => {
  const home = tmpDir(t);
  const atomic = createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker: seededMasker() });
  await writeSwitch({ home, atomic, now: NOW, ancestor: null, isTerminal: true, kind: "guard", action: "off", duration: "24h" });
  const until = new Date(NOW + 24 * HOUR).toISOString();
  assert.deepEqual(JSON.parse(readFileSync(switchFile(home), "utf8")), { v: 2, guard: { until } });
  assert.deepEqual(readSwitches({ home, now: NOW }).guard, { active: true, until });
});

test("a duration of one minute is the smallest that is accepted", () => {
  assert.equal(parseDuration("1m"), 60 * 1000);
  assert.throws(() => parseDuration("0m"), SwitchRefused);
  assert.throws(() => parseDuration("0h"), SwitchRefused);
});
