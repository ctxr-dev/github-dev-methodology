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

async function setUpRepo(t, { push = "ask", diff = `token ${SEED}\n` } = {}) {
  const home = await homeWithMerge(tmpDir(t, "secret-order-"), "ask");
  const registry = loadRegistry(join(ASSETS_DIR, "registry"));
  await setKey({ home, scope: "global", identity: IDENTITY, atomic: sharedAtomicOf(), registry, key: "permissions.push", value: push });
  const { work } = makeRepo();
  git(work, "switch", "-q", "-c", "feat/x");
  commitFile(work, "src/config.txt", diff);
  return { home, work, exec: execFor(home) };
}

function judge(client, { home, work, exec }) {
  const payload = { session_id: "s1", cwd: work, tool_name: TOOLS[client], tool_input: { command: PUSH }, tool_use_id: "u1", has_ui: true };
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

test("Codex denies the same push, because its lock cannot ask", async (t) => {
  const answer = await judge("codex", await setUpRepo(t));
  assert.equal(answer.d, "deny");
  assert.ok(holdsNoValue(answer));
});

test("a clean push still gets the question of the lock", async (t) => {
  const world = await setUpRepo(t, { diff: "nothing secret\n" });
  for (const client of ["claude", "omp"]) {
    const answer = await judge(client, world);
    assert.equal(answer.d, "ask", client);
    assert.match(answer.r, /^lock-push/, client);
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
