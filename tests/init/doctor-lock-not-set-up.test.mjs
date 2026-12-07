import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { resolveState } from "../../plugins/calmer/skills/calmer/scripts/clients/state.mjs";
import { readLayers } from "../../plugins/calmer/skills/calmer/scripts/core/config/layers.mjs";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/init-harness.mjs";
import { enforcedLockAnswers } from "../../plugins/calmer/skills/calmer/scripts/core/init/lock-lines.mjs";
import { REPO, fullRegistry, world } from "./lib/flow.mjs";
import { put, tmpDir } from "./lib/world.mjs";

const REPO_SCOPE = "repo:github.com/acme/widgets";
const PATHS = { global: ".", org: "orgs/github.com/acme", repo: "repos/github.com/acme/widgets" };
const LOCKS = ["commit", "push", "pr", "merge", "auto_merge"];
const NONE = "What agents may do on their own: no lock reaches this repository, because it is not set up here and your global layer holds none.";
const SOME = (parts) => `What agents may do on their own: only the locks in your global layer reach this repository, because it is not set up here: ${parts}.`;

const global = (set) => ({ scope: "global", set });
const org = (set) => ({ scope: "org:github.com/acme", set });
const repo = (set, active = false) => ({ scope: REPO_SCOPE, active, set });

function portsOf(t, layers, identity = REPO) {
  const registry = fullRegistry();
  const w = world(t, { identity: REPO, registry });
  return { registry, layersRead: { layers }, home: w.home, atomic: w.atomic, account: w.account, repoRoot: tmpDir(t, "doctor-repo-"), identity, skillFiles: [], all: false };
}

const lockLineOf = (ports) => doctorChecks(ports).find((line) => line.id === "init-locks");

test("doctor in a repository that is not set up shows only the global locks the hook enforces there", (t) => {
  const layers = [global({ "permissions.merge": "scoped", "permissions.push": "never", "permissions.commit": "never" }), org({ "permissions.pr": "never", "permissions.auto_merge": "never" }), repo({})];
  const line = lockLineOf(portsOf(t, layers));
  assert.equal(line.message, SOME("push never, merge ask"));
  assert.equal(line.level, "ok");
});

test("doctor says that no lock reaches a repository that is not set up when the global layer holds none", (t) => {
  const line = lockLineOf(portsOf(t, [org({ "permissions.merge": "never" }), repo({ "permissions.merge": "never" })]));
  assert.equal(line.message, NONE);
  assert.equal(line.level, "ok");
});

test("doctor in a set-up repository still shows the posture from every layer", (t) => {
  const line = lockLineOf(portsOf(t, [org({ "permissions.merge": "never" }), repo({}, true)]));
  assert.match(line.message, /^What agents may do on their own: Your own mix\. .*merge never, auto-merge ask\.$/);
});

test("doctor outside a repository keeps the posture sentence", (t) => {
  assert.match(lockLineOf(portsOf(t, [global({})], null)).message, /^What agents may do on their own: Careful team\./);
});

test("the locks doctor shows for a repository that is not set up agree with the hook for every mix of layers", (t) => {
  const mixes = [
    [],
    [global({ "permissions.merge": "scoped", "permissions.pr": "never" })],
    [org({ "permissions.push": "never" })],
    [global({ "permissions.push": "ask", "permissions.commit": "scoped" }), org({ "permissions.push": "never", "permissions.merge": "never" })],
    [global({ "permissions.auto_merge": "scoped" }), repo({ "permissions.auto_merge": "never" })],
  ];
  const registry = fullRegistry();
  for (const layers of mixes) {
    const w = world(t, { identity: REPO, registry });
    for (const layer of layers) put(join(w.home, PATHS[layer.scope.split(":")[0]], "config.json"), `${JSON.stringify({ v: 2, ...layer })}\n`);
    const enforced = resolveState({ home: w.home, cwd: w.account, ports: { identity: REPO, atomic: w.atomic, registry } }).permissions;
    const shown = enforcedLockAnswers({ registry, layers: readLayers({ home: w.home, identity: REPO, atomic: w.atomic, registry }) });
    for (const lock of LOCKS) assert.equal(shown[`permissions.${lock}`] ?? null, enforced[lock] ?? null, `${lock} in ${JSON.stringify(layers)}`);
  }
});
