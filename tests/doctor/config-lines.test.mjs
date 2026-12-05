import assert from "node:assert/strict";
import { test } from "node:test";
import { ConfigError } from "../../plugins/calmer/skills/calmer/scripts/core/config/layers.mjs";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/doctor.mjs";
import { configLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/config-lines.mjs";
import { doctorWorld } from "./lib/world.mjs";

const BROKEN = "/home/.calmer/config/repo/github.com/o/r.json: review.reviewers must be a list of names";

const configLinesOf = (t, layersRead) => doctorChecks(doctorWorld(t, { ports: { layersRead } }).ports).filter((line) => line.id === "config");

test("a settings file that breaks its schema shows one red config line that names the file and the key", (t) => {
  const found = configLinesOf(t, { layers: [], error: new ConfigError(BROKEN) });
  assert.deepEqual(found.map((line) => line.level), ["fail"]);
  assert.ok(found[0].message.includes(BROKEN), found[0].message);
});

test("the config line says that commands stop, drops the calmer prefix and the closing full stop of the error, and tells the next step", () => {
  const [line] = configLines({ layersRead: { layers: [], error: new ConfigError("/h/global.json: v must be 2.") } });
  assert.equal(line.message, "Calmer cannot read its settings, so commands that need them stop: /h/global.json: v must be 2. Fix this, then run calmer doctor again.");
});

test("settings that read fine, or settings that doctor has no port for, show no config line", (t) => {
  assert.deepEqual(configLines({ layersRead: { layers: [], error: null } }), []);
  assert.deepEqual(configLines({}), []);
  assert.deepEqual(configLinesOf(t, { layers: [], error: null }), []);
});
