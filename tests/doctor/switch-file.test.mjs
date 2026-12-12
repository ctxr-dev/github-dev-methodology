import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { notUnderstoodSwitchText, switchLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/sentinel.mjs";
import { HOUR, doctorWorld } from "./lib/world.mjs";

const writeSwitchFile = (home, content) => writeFileSync(join(home, "state", "switch.json"), typeof content === "string" ? content : JSON.stringify(content));

test("a switch file that doctor does not understand is one warning that says the locks stay on", (t) => {
  const { ports, home } = doctorWorld(t);
  const until = new Date(ports.now + HOUR).toISOString();
  for (const content of [{ v: 2, guard: { until }, extra: 1 }, { v: 2, extra: 1 }, { v: 3, guard: { until } }, { guard: { until } }, "{ not json", "null", "[]"]) {
    writeSwitchFile(home, content);
    const lines = switchLines(ports);
    assert.deepEqual(lines.map((line) => [line.id, line.level, line.message]), [["switch.file", "warn", notUnderstoodSwitchText]], JSON.stringify(content));
  }
  assert.match(notUnderstoodSwitchText, /does not understand/);
  assert.match(notUnderstoodSwitchText, /no switch is on/);
  assert.match(notUnderstoodSwitchText, /calmer config guard on/);
});

test("a missing or understood switch file adds no line about the file", (t) => {
  const { ports, home } = doctorWorld(t);
  assert.deepEqual(switchLines(ports), []);
  writeSwitchFile(home, { v: 2 });
  assert.deepEqual(switchLines(ports), []);
  writeSwitchFile(home, { v: 2, guard: { until: new Date(ports.now - HOUR).toISOString() } });
  assert.deepEqual(switchLines(ports), []);
});
