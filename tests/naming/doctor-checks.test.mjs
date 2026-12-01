import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/naming-engine.mjs";
import { loadRegistry } from "../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { SKILL_DIR } from "../seams/lib/tmp.mjs";
import { realGit } from "./lib/names.mjs";

const registry = loadRegistry(join(SKILL_DIR, "assets/registry"));
const repoLayer = (set, active = true) => ({ v: 2, scope: "repo:github.com/acme/widgets", set, active });
const portsOf = (layers, home = "/home/.calmer") => ({ home, registry, layersRead: { layers }, exec: { run: realGit } });

test("doctorChecks says nothing without a home and nothing for a repository that is not set up", () => {
  assert.deepEqual(doctorChecks(portsOf([repoLayer({})], null)), []);
  assert.deepEqual(doctorChecks(portsOf([])), []);
  assert.deepEqual(doctorChecks(portsOf([repoLayer({}, false)])), []);
});

test("doctorChecks gives the three good lines for the defaults, as the bridge did", () => {
  const lines = doctorChecks(portsOf([repoLayer({})]));
  assert.deepEqual(lines, ["branch", "title", "body"].map((kind) => ({ id: `naming.${kind}`, level: "ok", message: `${kind} pattern gives 4 good previews` })));
});

test("doctorChecks reads the stored patterns and fails on an unknown name", () => {
  const lines = doctorChecks(portsOf([repoLayer({ "naming.branch": { mode: "template", template: "<ticket>" }, "naming.body": { mode: "own" } })]));
  assert.deepEqual(lines.map((line) => [line.id, line.level]), [["naming.branch", "fail"], ["naming.title", "ok"], ["naming.body", "ok"]]);
  assert.match(lines[0].message, /unknown name: ticket/);
  assert.match(lines[2].message, /own rules/);
});
