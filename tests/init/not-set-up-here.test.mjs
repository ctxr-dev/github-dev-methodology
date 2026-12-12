import assert from "node:assert/strict";
import { test } from "node:test";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/init-harness.mjs";
import { REPO, fullRegistry, world } from "./lib/flow.mjs";
import { tmpDir } from "./lib/world.mjs";

const REPO_SCOPE = "repo:github.com/acme/widgets";

function portsOf(t, { layers = [], identity = REPO } = {}) {
  const registry = fullRegistry();
  const w = world(t, { identity: REPO, registry });
  return { registry, layersRead: { layers }, home: w.home, atomic: w.atomic, account: w.account, repoRoot: tmpDir(t, "doctor-repo-"), identity, skillFiles: [], all: false };
}

const setupLineOf = (ports) => doctorChecks(ports).find((line) => line.id === "init-repo");

test("doctorChecks tells the user the repo is not set up here when the repo layer is not active", (t) => {
  const line = setupLineOf(portsOf(t, { layers: [{ scope: REPO_SCOPE, set: {} }] }));
  assert.deepEqual(line === undefined ? line : [line.level, line.message], ["warn", "not set up here: run calmer init"]);
});

test("doctorChecks says nothing about setup when the repo layer is active or there is no repo", (t) => {
  assert.equal(setupLineOf(portsOf(t, { layers: [{ scope: REPO_SCOPE, active: true, set: {} }] })), undefined);
  assert.equal(setupLineOf(portsOf(t, { identity: null })), undefined);
});
