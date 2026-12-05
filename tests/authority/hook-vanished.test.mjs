import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { sharedAtomicOf } from "../../plugins/calmer/skills/calmer/scripts/clients/probe.mjs";
import { emptyLayer, writeLayer } from "../../plugins/calmer/skills/calmer/scripts/core/config/layers.mjs";
import { decide } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { SETTINGS_STATE } from "../../plugins/calmer/skills/calmer/scripts/core/authority/sentinel-state.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { STUB_PATTERNS } from "./lib/decide-kit.mjs";
import { buildHome, factsOf } from "./lib/home-kit.mjs";

const MASKER = { status: async () => ({ mode: "full" }), scan: async () => ({ hits: [], complete: true }), mask: async (text) => text };
const SWITCHES = { guard: { active: false }, secrets: { active: false } };
const NO_GIT = { run: () => ({ status: 1, stdout: "", stderr: "", error: null }) };
const SCRIPT = "/p/scripts/calmer.mjs";
const BLOCKED_MERGE = /^vanished-settings: Blocked: Calmer's settings vanished: run calmer doctor in a terminal/;
const LOCKED_CALL = /^vanished-settings: Calmer's settings vanished: run calmer doctor/;
const RESTORING = /^vanished-restore: (?:Blocked: )?Calmer's settings vanished: run calmer doctor/;
const NO_SCREEN_CALL = /^vanished-settings: Calmer: run this call while Calmer's settings are missing needs your yes\. This OMP session has no screen/;
const NO_SCREEN_RESTORE = /^vanished-restore: Calmer: write new settings while the old ones are missing needs your yes\. This OMP session has no screen/;

const CLIENTS = [
  { name: "claude", client: "claude", tool: "Bash", asks: "ask", locked: LOCKED_CALL, restoring: RESTORING },
  { name: "codex", client: "codex", tool: "Bash", asks: "deny", locked: LOCKED_CALL, restoring: RESTORING },
  { name: "omp with a screen", client: "omp", tool: "bash", hasUi: true, asks: "ask", locked: LOCKED_CALL, restoring: RESTORING },
  { name: "omp without a screen", client: "omp", tool: "bash", hasUi: false, asks: "deny", locked: NO_SCREEN_CALL, restoring: NO_SCREEN_RESTORE },
];

const homeOf = (account) => join(account, ".calmer");

function emptyHome(account) {
  mkdirSync(join(homeOf(account), "state"), { recursive: true });
  return `${homeOf(account)}\n`;
}

const SENTINELS = [
  { name: "a sentinel that names a home with no settings", text: emptyHome },
  { name: "an empty sentinel", text: () => "" },
  { name: "a sentinel that holds a relative path", text: () => "calmer-home\n" },
  { name: "a sentinel that names a folder that does not exist", text: (account) => `${join(account, "gone")}\n` },
];

function accountWith(t, sentinel) {
  const folder = tmpDir(t, "hook-vanished-");
  const cwd = join(folder, "work");
  mkdirSync(cwd, { recursive: true });
  if (sentinel !== null) writeFileSync(join(folder, ".calmer.configured"), sentinel(folder));
  return { folder, cwd };
}

async function settledAccount(t) {
  const world = accountWith(t, emptyHome);
  await writeLayer({ home: homeOf(world.folder), scope: "global", identity: null, atomic: sharedAtomicOf(), layer: emptyLayer("global", null) });
  return world;
}

function judge({ folder, cwd }, spec, command) {
  const screen = spec.hasUi === undefined ? {} : { has_ui: spec.hasUi };
  const payload = { session_id: "s1", cwd, permission_mode: "default", hook_event_name: "PreToolUse", tool_name: spec.tool, tool_input: { command }, tool_use_id: "call-1", ...screen };
  return runHook({ client: spec.client, event: "PreToolUse", payload, env: {}, ports: { account: folder, exec: NO_GIT, masker: MASKER, switches: SWITCHES, now: Date.now, script: SCRIPT } });
}

for (const shape of SENTINELS) {
  test(`${shape.name}: a real hook call denies a merge, asks for a locked push and passes an ordinary call`, async (t) => {
    const world = accountWith(t, shape.text);
    for (const spec of CLIENTS) {
      const merge = await judge(world, spec, "gh pr merge 5");
      assert.equal(merge.d, "deny", `${spec.name} merge`);
      assert.match(merge.r, BLOCKED_MERGE, `${spec.name} merge`);
      const push = await judge(world, spec, "git push origin feature");
      assert.equal(push.d, spec.asks, `${spec.name} push`);
      assert.match(push.r, spec.locked, `${spec.name} push`);
      assert.deepEqual(await judge(world, spec, "ls"), { d: "allow" }, `${spec.name} ls`);
    }
  });

  test(`${shape.name}: a real hook call asks before a write of new settings, and a client that cannot ask denies it`, async (t) => {
    const world = accountWith(t, shape.text);
    for (const spec of CLIENTS) {
      for (const command of [`node ${SCRIPT} init`, `node ${SCRIPT} config set permissions.merge ask`]) {
        const answer = await judge(world, spec, command);
        assert.equal(answer.d, spec.asks, `${spec.name} ${command}`);
        assert.match(answer.r, spec.restoring, `${spec.name} ${command}`);
      }
    }
  });
}

test("a sentinel that names a home with settings, and no sentinel at all, are not the vanished state", async (t) => {
  for (const world of [await settledAccount(t), accountWith(t, null)]) {
    for (const spec of CLIENTS) {
      for (const command of ["gh pr merge 5", "git push origin feature", "ls", `node ${SCRIPT} init`]) {
        const answer = await judge(world, spec, command);
        assert.doesNotMatch(answer.r ?? "", /vanished/, `${spec.name} ${command}`);
      }
    }
  }
});

test("a sentinel that cannot be read counts as the vanished state, and a state that the caller gives is not replaced", async (t) => {
  const world = buildHome();
  t.after(world.remove);
  const unreadable = join(world.root, "unreadable");
  mkdirSync(join(unreadable, ".calmer.configured"), { recursive: true });
  const context = { client: "claude", cap: {}, config: { setUp: false, permissions: {} }, patterns: STUB_PATTERNS, markers: [], cwd: world.cwd, env: {}, protectedFacts: factsOf(world) };
  const derived = await decide("gh pr merge 5", { ...context, account: unreadable });
  assert.deepEqual([derived.decision, derived.rule], ["deny", "vanished-settings"]);
  const given = await decide("gh pr merge 5", { ...context, account: unreadable, settingsState: SETTINGS_STATE.configured });
  assert.notEqual(given.rule, "vanished-settings");
  const settled = await decide("gh pr merge 5", { ...context, account: world.account });
  assert.notEqual(settled.rule, "vanished-settings");
});
