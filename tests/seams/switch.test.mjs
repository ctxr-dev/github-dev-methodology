import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { switchFile } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import {
  MAX_AHEAD_MS, SWITCH_FILE_STATE, SwitchRefused, parseDuration, readSwitchFile, readSwitches, writeSwitch,
} from "../../plugins/calmer/skills/calmer/scripts/core/switch.mjs";
import { seededMasker } from "./lib/masker.mjs";
import { SKILL_DIR, tmpDir, writeFiles } from "./lib/tmp.mjs";

const NOW = Date.parse("2026-12-01T10:00:00.000Z");
const at = (offsetMs) => new Date(NOW + offsetMs).toISOString();
const HOUR = 60 * 60 * 1000;

function homeWith(t, content) {
  const home = tmpDir(t);
  if (content !== undefined) writeFiles(home, { "state/switch.json": content });
  return home;
}

test("the reader honours a switch only until its end time", (t) => {
  const home = homeWith(t, JSON.stringify({ v: 2, guard: { until: at(HOUR) }, secrets: { until: at(-1) } }));
  const answer = readSwitches({ home, now: NOW });
  assert.deepEqual(answer.guard, { active: true, until: at(HOUR) });
  assert.deepEqual(answer.secrets, { active: false, until: null });
  assert.equal(readSwitches({ home, now: NOW + HOUR + 1 }).guard.active, false);
});

test("the reader ignores a switch that ends more than 24 hours ahead", (t) => {
  const home = homeWith(t, JSON.stringify({ v: 2, guard: { until: at(MAX_AHEAD_MS) }, secrets: { until: at(MAX_AHEAD_MS + 1) } }));
  const answer = readSwitches({ home, now: NOW });
  assert.equal(answer.guard.active, true);
  assert.equal(answer.secrets.active, false);
});

test("a missing, corrupt, newer or garbled file means no active switch and the reader writes nothing", (t) => {
  for (const content of [undefined, "{ nope", JSON.stringify({ v: 3, guard: { until: at(HOUR) } }), JSON.stringify({ v: 2, guard: { until: "tomorrow" } }), "null"]) {
    const home = homeWith(t, content);
    assert.deepEqual(readSwitches({ home, now: NOW }), { guard: { active: false, until: null }, secrets: { active: false, until: null } });
    if (content !== undefined) assert.equal(readFileSync(switchFile(home), "utf8"), content);
  }
});

test("a file with a key that no switch uses is not understood, so no switch of it is honoured", (t) => {
  const home = homeWith(t, JSON.stringify({ v: 2, guard: { until: at(HOUR) }, secrets: { until: at(HOUR) }, extra: 1 }));
  assert.deepEqual(readSwitchFile({ home }), { state: SWITCH_FILE_STATE.notUnderstood, value: null });
  assert.deepEqual(readSwitches({ home, now: NOW }), { guard: { active: false, until: null }, secrets: { active: false, until: null } });
});

test("the file reader tells a missing file, a file it understands and a file it does not understand apart", (t) => {
  assert.deepEqual(readSwitchFile({ home: homeWith(t) }), { state: SWITCH_FILE_STATE.absent, value: null });
  const document = { v: 2, guard: { until: at(HOUR) } };
  assert.deepEqual(readSwitchFile({ home: homeWith(t, JSON.stringify(document)) }), { state: SWITCH_FILE_STATE.understood, value: document });
  assert.equal(readSwitchFile({ home: homeWith(t, JSON.stringify({ v: 2 })) }).state, SWITCH_FILE_STATE.understood);
  for (const content of ["{ nope", "null", "[]", "5", JSON.stringify({ v: 3 }), JSON.stringify({ guard: { until: at(HOUR) } }), JSON.stringify({ v: 2, extra: 1 })]) {
    assert.deepEqual(readSwitchFile({ home: homeWith(t, content) }), { state: SWITCH_FILE_STATE.notUnderstood, value: null }, content);
  }
});

test("a switch file that cannot be read for another reason than being missing is not understood", (t) => {
  const refused = () => { throw Object.assign(new Error("denied"), { code: "EACCES" }); };
  assert.equal(readSwitchFile({ home: homeWith(t), read: refused }).state, SWITCH_FILE_STATE.notUnderstood);
  assert.equal(readSwitches({ home: homeWith(t), now: NOW, read: refused }).guard.active, false);
});

test("durations are minutes or hours, at most 24 hours", () => {
  assert.equal(parseDuration("30m"), 30 * 60 * 1000);
  assert.equal(parseDuration("2h"), 2 * HOUR);
  assert.equal(parseDuration(), HOUR);
  for (const bad of ["25h", "0m", "5", "h", "1d", "-1h"]) assert.throws(() => parseDuration(bad), SwitchRefused);
});

function writer(t) {
  const home = tmpDir(t);
  const atomic = createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker: seededMasker() });
  return { home, atomic, base: { home, atomic, now: NOW, ancestor: null, isTerminal: true } };
}

test("the writer turns a switch off until an end time and on again, one kind at a time", async (t) => {
  const { home, base } = writer(t);
  await writeSwitch({ ...base, kind: "guard", action: "off", duration: "2h" });
  await writeSwitch({ ...base, kind: "secrets", action: "off" });
  assert.deepEqual(JSON.parse(readFileSync(switchFile(home), "utf8")), { v: 2, guard: { until: at(2 * HOUR) }, secrets: { until: at(HOUR) } });
  await writeSwitch({ ...base, kind: "guard", action: "on" });
  assert.deepEqual(JSON.parse(readFileSync(switchFile(home), "utf8")), { v: 2, secrets: { until: at(HOUR) } });
});

test("the writer drops a key that no switch uses, so the file it writes is one the readers understand", async (t) => {
  const { home, base } = writer(t);
  writeFiles(home, { "state/switch.json": JSON.stringify({ v: 2, secrets: { until: at(HOUR) }, extra: 1 }) });
  await writeSwitch({ ...base, kind: "guard", action: "off", duration: "2h" });
  const written = JSON.parse(readFileSync(switchFile(home), "utf8"));
  assert.deepEqual(written, { v: 2, secrets: { until: at(HOUR) }, guard: { until: at(2 * HOUR) } });
  assert.equal(readSwitches({ home, now: NOW }).guard.active, true);
});

test("the writer refuses under a client, with no terminal and for an unknown kind", async (t) => {
  const { base } = writer(t);
  await assert.rejects(() => writeSwitch({ ...base, kind: "guard", action: "off", ancestor: "claude" }), /refuses to run under a client/);
  await assert.rejects(() => writeSwitch({ ...base, kind: "guard", action: "off", ancestor: "unknown" }), /under a client/);
  await assert.rejects(() => writeSwitch({ ...base, kind: "guard", action: "off", isTerminal: false }), /needs a terminal/);
  await assert.rejects(() => writeSwitch({ ...base, kind: "everything", action: "off" }), /not a switch/);
});
