import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { hookSwitches } from "../../plugins/calmer/skills/calmer/scripts/clients/switches.mjs";
import { switchLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/sentinel.mjs";
import { readSwitches } from "../../plugins/calmer/skills/calmer/scripts/core/switch.mjs";

const NOW = Date.parse("2030-01-01T10:00:00.000Z");
const HOUR = 3600e3;
const at = (offset) => new Date(NOW + offset).toISOString();

const SHAPES = [
  ["a guard one hour ahead", { v: 2, guard: { until: at(HOUR) } }, [true, false]],
  ["a guard exactly 24 hours ahead", { v: 2, guard: { until: at(24 * HOUR) } }, [true, false]],
  ["a guard 24 hours and a second ahead", { v: 2, guard: { until: at(24 * HOUR + 1000) } }, [false, false]],
  ["a guard that has passed", { v: 2, guard: { until: at(-1000) } }, [false, false]],
  ["a guard whose end is text", { v: 2, guard: { until: "tomorrow" } }, [false, false]],
  ["a guard whose end is a number", { v: 2, guard: { until: NOW + HOUR } }, [false, false]],
  ["a guard end without a zone", { v: 2, guard: { until: "2030-01-01T10:30:00" } }, [false, false]],
  ["a guard end with an offset", { v: 2, guard: { until: "2030-01-01T12:30:00+02:00" } }, [true, false]],
  ["a guard at the largest date", { v: 2, guard: { until: "+275760-09-13T00:00:00.000Z" } }, [false, false]],
  ["a guard entry without an end", { v: 2, guard: {} }, [false, false]],
  ["a guard entry with another key", { v: 2, guard: { until: at(HOUR), why: "x" } }, [true, false]],
  ["an unknown top-level key beside a valid guard", { v: 2, guard: { until: at(HOUR) }, extra: 1 }, [false, false]],
  ["an unknown top-level key beside a valid secrets switch", { v: 2, secrets: { until: at(HOUR) }, extra: 1 }, [false, false]],
  ["an unknown top-level key alone", { v: 2, extra: 1 }, [false, false]],
  ["version 1", { v: 1, guard: { until: at(HOUR) } }, [false, false]],
  ["no version", { guard: { until: at(HOUR) } }, [false, false]],
  ["both switches", { v: 2, guard: { until: at(HOUR) }, secrets: { until: at(2 * HOUR) } }, [true, true]],
  ["a secrets switch 25 hours ahead", { v: 2, secrets: { until: at(25 * HOUR) } }, [false, false]],
  ["a list", [], [false, false]],
  ["a guard that is true", { v: 2, guard: true }, [false, false]],
  ["null", null, [false, false]],
  ["text that is not JSON", "{not json", [false, false]],
];

function homeWith(t, document) {
  const home = mkdtempSync(join(tmpdir(), "calmer-switch-parity-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  mkdirSync(join(home, "state"));
  writeFileSync(join(home, "state", "switch.json"), typeof document === "string" ? document : JSON.stringify(document));
  return home;
}

const activeOf = (found) => [found.guard.active, found.secrets.active];

test("the hook and doctor read every switch file shape the same way, and an unknown key leaves both switches off", (t) => {
  assert.equal(SHAPES.length, 22);
  for (const [name, document, expected] of SHAPES) {
    const home = homeWith(t, document);
    assert.deepEqual(activeOf(hookSwitches({ home, now: NOW })), expected, `hook: ${name}`);
    assert.deepEqual(activeOf(readSwitches({ home, now: NOW })), expected, `doctor reader: ${name}`);
    assert.deepEqual(hookSwitches({ home, now: NOW }), readSwitches({ home, now: NOW }), `same answer: ${name}`);
  }
});

test("doctor prints a switch line exactly when the hook honours the switch", (t) => {
  for (const [name, document, expected] of SHAPES) {
    const home = homeWith(t, document);
    const kinds = switchLines({ home, now: NOW, read: readFileSync }).map((line) => line.id);
    const printed = ["switch.guard", "switch.secrets"].map((id) => kinds.includes(id));
    assert.deepEqual(printed, expected, `doctor lines: ${name}`);
  }
});

test("the hook reads the switch file through its read port, at the time it is given", () => {
  const text = JSON.stringify({ v: 2, guard: { until: at(HOUR) } });
  const read = () => text;
  assert.equal(hookSwitches({ home: "/nowhere", now: NOW, read }).guard.active, true);
  assert.equal(hookSwitches({ home: "/nowhere", now: NOW + 2 * HOUR, read }).guard.active, false);
  assert.equal(hookSwitches({ home: "/nowhere", now: NOW }).guard.active, false);
});

test("the hook reader answers off without a home", () => {
  for (const home of [null, undefined]) assert.deepEqual(hookSwitches({ home, now: NOW }), { guard: { active: false, until: null }, secrets: { active: false, until: null } });
});
