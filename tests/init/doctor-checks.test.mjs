import assert from "node:assert/strict";
import { test } from "node:test";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/init-harness.mjs";
import { REPO, fullRegistry, world } from "./lib/flow.mjs";
import { tmpDir } from "./lib/world.mjs";

function portsOf(t, layers = [], extra = {}) {
  const registry = fullRegistry();
  const w = world(t, { identity: REPO, registry });
  return { registry, layersRead: { layers }, home: w.home, atomic: w.atomic, account: w.account, repoRoot: tmpDir(t, "doctor-repo-"), skillFiles: [], all: false, ...extra };
}

test("doctorChecks returns the lock line and the scan line, and leaves the home and record lines to doctor", (t) => {
  const lines = doctorChecks(portsOf(t));
  assert.deepEqual(lines.map((line) => [line.id, line.level]), [["init-locks", "ok"], ["harness-scan", "ok"]]);
  assert.match(lines[0].message, /Careful team/);
  assert.match(lines[1].message, /^found none in \d+ files; this does not prove you have no rules$/);
});

test("doctorChecks warns on an opened lock and, with --all, adds the scan table and the exclusions", (t) => {
  const layers = [{ scope: "global", set: { "permissions.merge": "scoped" } }];
  const lines = doctorChecks(portsOf(t, layers, { all: true }));
  assert.equal(lines[0].level, "warn");
  assert.deepEqual(lines.map((line) => line.id).filter((id) => id.startsWith("harness-scan.")), ["harness-scan.table", "harness-scan.exclusions"]);
  assert.ok(lines.every((line) => !["init-home", "init-records"].includes(line.id)));
});
