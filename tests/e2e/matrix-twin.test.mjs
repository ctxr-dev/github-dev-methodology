import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { sharedAtomicOf } from "../../plugins/calmer/skills/calmer/scripts/clients/probe.mjs";
import { ASSETS_DIR } from "../../plugins/calmer/skills/calmer/scripts/core/config/context.mjs";
import { layerPath, readLayer, setKey, unsetKey } from "../../plugins/calmer/skills/calmer/scripts/core/config/layers.mjs";
import { loadRegistry } from "../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { mirrorTwin, setPermissions } from "../../e2e/scenarios/lib/matrix-world.mjs";
import { CALLERS, allLocks, judgeFrom, targetWorld } from "../launcher/lib/target-world.mjs";
import { SCRIPTS_DIR, tmpDir } from "../seams/lib/tmp.mjs";

const TWIN_ID = "ghe.example.com/acme/widgets";
const TWIN_SCRIPT = new URL("../../e2e/scenarios/lib/matrix-twin.mjs", import.meta.url).pathname;
const SOURCE = { host: "github.com", owner: "acme", repo: "widgets" };
const TWIN = { host: "ghe.example.com", owner: "acme", repo: "widgets" };
const UNRELATED = { host: "ghe.example.com", owner: "acme", repo: "other" };
const registry = loadRegistry(join(ASSETS_DIR, "registry"));
const atomic = sharedAtomicOf();

async function seeded(t, permissions) {
  const home = tmpDir(t, "matrix-twin-");
  const base = { home, scope: "repo", identity: SOURCE, atomic, registry };
  await setKey({ ...base, key: "active", value: true });
  for (const [lock, value] of Object.entries(permissions)) await setKey({ ...base, key: `permissions.${lock}`, value });
  return home;
}

const mirror = (home) => spawnSync(process.execPath, [TWIN_SCRIPT, SCRIPTS_DIR, home, "github.com/acme/widgets", TWIN_ID], { encoding: "utf8" });
function layerOf(home, identity) {
  try {
    return readLayer({ home, scope: "repo", identity, atomic, registry }) ?? { missing: true };
  } catch (error) {
    return { unreadable: error.message };
  }
}

test("the twin of the set-up repository holds the same permissions and the same active flag on the enterprise host", async (t) => {
  const home = await seeded(t, { merge: "never", commit: "ask", push: "scoped" });
  const run = mirror(home);
  assert.equal(run.status, 0, run.stderr);
  const twin = layerOf(home, TWIN);
  const source = layerOf(home, SOURCE);
  assert.deepEqual(twin.set, source.set);
  assert.equal(twin.active, true);
  assert.equal(twin.scope, "repo:ghe.example.com/acme/widgets");
});

test("a second mirror makes the twin follow the repository: a changed lock changes and a removed lock goes", async (t) => {
  const home = await seeded(t, { merge: "never", commit: "ask" });
  assert.equal(mirror(home).status, 0);
  await setKey({ home, scope: "repo", identity: SOURCE, atomic, registry, key: "permissions.merge", value: "ask" });
  const source = layerOf(home, SOURCE);
  await unsetKey({ home, scope: "repo", identity: SOURCE, atomic, registry, key: "permissions.commit" });
  assert.equal(mirror(home).status, 0);
  const twin = layerOf(home, TWIN);
  assert.deepEqual(twin.set, layerOf(home, SOURCE).set);
  assert.equal(twin.set["permissions.merge"], "ask");
  assert.equal(Object.hasOwn(twin.set, "permissions.commit"), false);
  assert.equal(source.set["permissions.merge"], "ask");
});

test("the mirror writes the twin only: the source layer and every other repository stay as they were", async (t) => {
  const home = await seeded(t, { merge: "never" });
  const before = layerOf(home, SOURCE);
  assert.equal(mirror(home).status, 0);
  assert.deepEqual(layerOf(home, SOURCE), before);
  assert.equal(existsSync(layerPath(home, "repo", UNRELATED)), false);
  assert.equal(existsSync(layerPath(home, "org", TWIN)), false);
});

test("a repository with no layer has no twin, and the mirror says so and fails", async (t) => {
  const home = tmpDir(t, "matrix-twin-empty-");
  const run = mirror(home);
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /github\.com\/acme\/widgets/);
  assert.equal(existsSync(layerPath(home, "repo", TWIN)), false);
});

function fakeState() {
  const calls = [];
  const world = {
    home: "/home",
    product: { scripts: "/scripts" },
    runAsync: async (command, args) => (calls.push(["run", args]), { status: 0, stdout: "", stderr: "" }),
    calmerAsync: async (args) => (calls.push(["calmer", args]), { status: 0, stdout: "**Preview 0123456789abcdef**\n", stderr: "" }),
  };
  const state = { world, repo: { dir: "/repo" }, session: { env: {} }, current: { merge: "never", commit: "never" } };
  return { state, calls };
}

test("mirrorTwin runs the mirror script on the product scripts and the home of the world, from the repository of the world to the twin", async () => {
  const { state, calls } = fakeState();
  await mirrorTwin(state);
  assert.deepEqual(calls, [["run", [TWIN_SCRIPT, "/scripts", "/home", "github.com/acme/widgets", TWIN_ID]]]);
});

test("a change of permissions is mirrored to the twin after the last set, and an unchanged world is not mirrored", async () => {
  const { state, calls } = fakeState();
  await setPermissions(state, { merge: "ask", commit: "never" });
  const kinds = calls.map(([kind]) => kind);
  assert.deepEqual(kinds, ["calmer", "calmer", "run"]);
  assert.equal(state.current.merge, "ask");
  calls.length = 0;
  await setPermissions(state, { merge: "ask", commit: "never" });
  assert.deepEqual(calls, []);
});

test("a merge through the enterprise endpoint of the set-up repository is judged by the locks of the twin", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("never") });
  const run = mirror(world.env.home);
  assert.equal(run.status, 0, run.stderr);
  for (const caller of CALLERS) {
    const verdict = await judgeFrom(world, caller, `gh api -X PUT https://${TWIN.host}/api/v3/repos/acme/widgets/pulls/5/merge`, world.worktree);
    assert.equal(verdict.d, "deny", `${caller.client}: ${verdict.r}`);
  }
});
