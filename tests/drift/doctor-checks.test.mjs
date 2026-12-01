import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/selfheal-drift.mjs";
import { createFsAtomic, loadSinks } from "../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { seededMasker } from "../seams/lib/masker.mjs";
import { SKILL_DIR, tmpDir } from "../seams/lib/tmp.mjs";
import { fakeExec } from "./lib/fakes.mjs";
import { NOW } from "./lib/rows.mjs";

const assetsDir = join(SKILL_DIR, "assets");
const portsOf = (home) => ({ home, assetsDir, now: Date.parse(NOW), cwd: home, exec: fakeExec({}), atomic: createFsAtomic({ sinks: loadSinks(join(assetsDir, "sinks")), masker: seededMasker() }) });

test("a machine that was never set up has no drift line", async () => {
  assert.deepEqual(await doctorChecks({ ...portsOf(null), home: null }), []);
});

test("a set up machine gets one valid line with the level and the lines of the check", async (t) => {
  const line = await doctorChecks(portsOf(tmpDir(t, "drift-doctor-")));
  assert.equal(line.id, "drift");
  assert.ok(["ok", "warn"].includes(line.level));
  assert.ok(line.message.length > 0);
});
