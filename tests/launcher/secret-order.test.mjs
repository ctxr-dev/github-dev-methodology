import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { sharedAtomicOf } from "../../plugins/calmer/skills/calmer/scripts/clients/probe.mjs";
import { ASSETS_DIR } from "../../plugins/calmer/skills/calmer/scripts/core/config/context.mjs";
import { setKey } from "../../plugins/calmer/skills/calmer/scripts/core/config/layers.mjs";
import { loadRegistry } from "../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { commitFile, execFor, git, makeRepo } from "../secrets/controls/gitfix.mjs";
import { SEED } from "../seams/lib/masker.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { IDENTITY, homeWithMerge } from "./lib/scoped-home.mjs";
import { masker } from "./lib/secret-env.mjs";

const PUSH = "git push origin feat/x";
const TOOLS = { claude: "Bash", codex: "Bash", omp: "bash" };
const CAN_ASK = [["claude", "claude", {}], ["claude in default mode", "claude", { permission_mode: "default" }], ["omp with a UI", "omp", {}]];
const CANNOT_ASK = [
  ["codex", "codex", {}],
  ["claude in bypassPermissions mode", "claude", { permission_mode: "bypassPermissions" }],
  ["claude in acceptEdits mode", "claude", { permission_mode: "acceptEdits" }],
  ["omp with no UI", "omp", { has_ui: false }],
];
const TERMINAL = /^lock-push: Calmer: push needs your yes\./;

async function setUpRepo(t, { push = "ask", diff = `token ${SEED}\n` } = {}) {
  const home = await homeWithMerge(tmpDir(t, "secret-order-"), "ask");
  const registry = loadRegistry(join(ASSETS_DIR, "registry"));
  await setKey({ home, scope: "global", identity: IDENTITY, atomic: sharedAtomicOf(), registry, key: "permissions.push", value: push });
  const { work } = makeRepo();
  git(work, "switch", "-q", "-c", "feat/x");
  commitFile(work, "src/config.txt", diff);
  return { home, work, exec: execFor(home) };
}

function judge(client, { home, work, exec }, extra = {}) {
  const payload = { session_id: "s1", cwd: work, tool_name: TOOLS[client], tool_input: { command: PUSH }, tool_use_id: "u1", has_ui: true, ...extra };
  const ports = { account: home, home, identity: IDENTITY, exec, masker, now: Date.now, script: "/p/scripts/calmer.mjs" };
  return runHook({ client, event: "PreToolUse", payload, env: {}, ports });
}

const holdsNoValue = (answer) => !JSON.stringify(answer).includes(SEED) && !JSON.stringify(answer).includes("SEEDED");

test("a push whose diff holds a token is denied for the secret when the lock only asks, on Claude and OMP", async (t) => {
  const world = await setUpRepo(t);
  for (const client of ["claude", "omp"]) {
    const answer = await judge(client, world);
    assert.equal(answer.d, "deny", `${client}: ${answer.r}`);
    assert.match(answer.r, /seems to contain a secret/, client);
    assert.doesNotMatch(answer.r, /^lock-push/, client);
    assert.ok(holdsNoValue(answer), client);
  }
});

for (const [name, client, extra] of CANNOT_ASK) {
  test(`${name}: a push whose diff holds a token is denied for the secret, not sent to the terminal`, async (t) => {
    const answer = await judge(client, await setUpRepo(t), extra);
    assert.equal(answer.d, "deny", answer.r);
    assert.match(answer.r, /seems to contain a secret/);
    assert.doesNotMatch(answer.r, /^lock-push/);
    assert.doesNotMatch(answer.r, /needs your yes/);
    assert.ok(holdsNoValue(answer));
  });

  test(`${name}: the denied secret leaves its block record before the answer`, async (t) => {
    const world = await setUpRepo(t);
    const answer = await judge(client, world, extra);
    const id = /calmer secrets allow ([0-9a-f]+)/.exec(answer.r)?.[1];
    assert.ok(id !== undefined, answer.r);
    assert.ok(existsSync(join(world.home, "state", "scan", "block", `${id}.json`)));
  });

  test(`${name}: a clean push still gets the terminal instruction of the lock, in the plain answer`, async (t) => {
    const answer = await judge(client, await setUpRepo(t, { diff: "nothing secret\n" }), extra);
    assert.equal(answer.d, "deny");
    assert.match(answer.r, TERMINAL);
    assert.deepEqual(Object.keys(answer).sort(), ["d", "r"]);
  });

  test(`${name}: a lock that never allows the push keeps its own reason, whatever the diff holds`, async (t) => {
    for (const diff of [`token ${SEED}\n`, "nothing secret\n"]) {
      const answer = await judge(client, await setUpRepo(t, { push: "never", diff }), extra);
      assert.equal(answer.d, "deny");
      assert.match(answer.r, /^lock-push/);
      assert.match(answer.r, /your setting for it is Never/);
      assert.doesNotMatch(answer.r, /seems to contain a secret|needs your yes/);
    }
  });

  test(`${name}: with the secrets switch on, the lock keeps its terminal instruction`, async (t) => {
    const world = await setUpRepo(t);
    mkdirSync(join(world.home, "state"), { recursive: true });
    writeFileSync(join(world.home, "state", "switch.json"), JSON.stringify({ v: 2, secrets: { until: new Date(Date.now() + 3_600_000).toISOString() } }));
    const answer = await judge(client, world, extra);
    assert.equal(answer.d, "deny");
    assert.match(answer.r, TERMINAL);
  });
}

test("a clean push still gets the question of the lock", async (t) => {
  const world = await setUpRepo(t, { diff: "nothing secret\n" });
  for (const [name, client, extra] of CAN_ASK) {
    const answer = await judge(client, world, extra);
    assert.equal(answer.d, "ask", name);
    assert.match(answer.r, /^lock-push/, name);
    assert.deepEqual(Object.keys(answer).sort(), ["d", "r"], name);
  }
});

test("a lock that denies keeps its own reason and its own decision", async (t) => {
  const world = await setUpRepo(t, { push: "never" });
  for (const client of ["claude", "codex", "omp"]) {
    const answer = await judge(client, world);
    assert.equal(answer.d, "deny", client);
    assert.match(answer.r, /^lock-push/, client);
  }
});

test("with the secrets switch on, the lock asks as it did", async (t) => {
  const world = await setUpRepo(t);
  mkdirSync(join(world.home, "state"), { recursive: true });
  writeFileSync(join(world.home, "state", "switch.json"), JSON.stringify({ v: 2, secrets: { until: new Date(Date.now() + 3_600_000).toISOString() } }));
  const answer = await judge("claude", world);
  assert.equal(answer.d, "ask");
  assert.match(answer.r, /^lock-push/);
});

test("a denied secret leaves its block record before the answer", async (t) => {
  const world = await setUpRepo(t);
  const answer = await judge("claude", world);
  const id = /calmer secrets allow ([0-9a-f]+)/.exec(answer.r)?.[1];
  assert.ok(id !== undefined, answer.r);
  assert.ok(existsSync(join(world.home, "state", "scan", "block", `${id}.json`)));
});
