import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createExtension } from "../../plugins/calmer/omp/extension.js";
import { start } from "../../plugins/calmer/omp/stage2.js";
import { bashCall, fakeCtx, fakePi, makeAccount as makeOmpAccount, textResult } from "../launcher/lib/omp-tree.mjs";
import { copyProduct, makeAccount as makeLauncherAccount, pointAtAccount } from "../launcher/lib/sandbox.mjs";
import { homeWithMerge } from "../launcher/lib/scoped-home.mjs";
import { branchFragmentsOf, branchWithC1Byte, entriesOf, fragmentsOf, inputFor, leaksIn, makeCanary, makeRepo, makeSessionRepo, readTree, recordGit, runEntry, sendCalls } from "./hook-world.mjs";

const CLIENTS = [
  { client: "claude", file: "hooks.json", variable: "CLAUDE_PLUGIN_ROOT", events: ["PostToolUse", "PostToolUseFailure", "PreToolUse", "SessionStart"] },
  { client: "codex", file: "codex-hooks.json", variable: "PLUGIN_ROOT", events: ["PostToolUse", "PreToolUse", "SessionStart"] },
];
const OMP_HANDLERS = ["input", "session_start", "tool_call", "tool_result"];

const canary = makeCanary();
const branch = branchWithC1Byte();
const canaryFragments = fragmentsOf(canary);
const branchFragments = branchFragmentsOf(branch);

const worlds = {};

async function openWorld({ setUp, makeCwd }) {
  const product = copyProduct();
  const account = makeLauncherAccount(product.root);
  pointAtAccount(product.plugin, account.account);
  recordGit(account.home);
  if (setUp) await homeWithMerge(account.home, "ask");
  const cwd = makeCwd();
  return { product, account, cwd, close: () => (product.drop(), rmSync(cwd.root, { recursive: true, force: true })) };
}

before(async () => {
  worlds.tools = await openWorld({ setUp: false, makeCwd: () => makeRepo({ canary, branch }) });
  worlds.session = await openWorld({ setUp: true, makeCwd: () => makeSessionRepo({ canary }) });
});

after(() => Object.values(worlds).forEach((world) => world.close()));

const worldOf = (event) => (event === "SessionStart" ? worlds.session : worlds.tools);
const casesOf = (event) => (event === "PreToolUse" ? sendCalls(branch).map(([label, command]) => ({ label, command })) : [{ label: "the canary in the call", command: "printenv CANARY" }]);

function proveTheHookRan({ client, event, run, world }) {
  assert.equal(run.status, 0, run.stderr);
  assert.equal(existsSync(join(world.account.state, `hook-failed.${client}`)), false);
  if (event === "PreToolUse") {
    const answer = JSON.parse(run.stdout).hookSpecificOutput;
    assert.equal(answer.hookEventName, "PreToolUse");
    assert.ok(["deny", "ask"].includes(answer.permissionDecision), run.stdout);
    assert.ok(answer.permissionDecisionReason.length > 0);
  }
  if (event === "SessionStart") assert.match(JSON.parse(run.stdout).hookSpecificOutput.additionalContext, /^Calmer is set up in this repository\./);
  if (event === "PostToolUse") assert.ok(existsSync(join(world.account.state, `hook-post.${client}`)));
}

function assertNoLeak(seen, label) {
  assert.deepEqual(leaksIn(seen, canaryFragments), [], `${label}: the canary`);
  assert.deepEqual(leaksIn(seen, branchFragments), [], `${label}: the branch`);
}

function drive({ file, variable, event, command }) {
  const world = worldOf(event);
  const entry = entriesOf(world.product.plugin, file).find((found) => found.event === event);
  const input = inputFor({ event, cwd: world.cwd.work, canary, command });
  const run = runEntry({ command: entry.command, variable, plugin: world.product.plugin, input, env: { CANARY: canary } });
  return { run, world };
}

for (const { client, file, variable, events } of CLIENTS) {
  test(`${client}: the hook entries of the plugin are the ones the canary drives`, () => {
    assert.deepEqual(entriesOf(worlds.tools.product.plugin, file).map((entry) => entry.event).sort(), events);
  });

  for (const event of events) {
    for (const { label, command } of casesOf(event)) {
      test(`${client} ${event}: ${label} leaves no output that holds the canary`, () => {
        const { run, world } = drive({ file, variable, event, command });
        proveTheHookRan({ client, event, run, world });
        assertNoLeak([run.stdout, run.stderr, readTree(world.account.home)].join("\n"), label);
      });
    }
  }
}

test("claude PostToolUse: the hook replaces the canary in the tool output and the replacement holds no part of it", () => {
  const { run } = drive({ file: "hooks.json", variable: "CLAUDE_PLUGIN_ROOT", event: "PostToolUse", command: "printenv CANARY" });
  assert.match(run.stdout, /\*{4}\.\.\.\(\d+\)/);
  assertNoLeak(run.stdout, "PostToolUse output");
});

test("omp: no handler of the extension returns, sends or records a value that holds the canary", async (t) => {
  const omp = makeOmpAccount(t);
  recordGit(omp.home);
  await homeWithMerge(omp.home, "ask");
  const pi = fakePi();
  let stage = null;
  const extension = createExtension({ loadStageTwo: async (options) => (stage = await start({ ...options, account: omp.account, cwd: worlds.tools.cwd.work, env: { CANARY: canary } })) });
  await extension(pi);
  t.after(() => stage?.close());
  assert.deepEqual(Object.keys(pi.handlers).sort(), OMP_HANDLERS);
  const ctx = fakeCtx({ cwd: worlds.tools.cwd.work });
  const returned = [];
  const handle = async (name, ...args) => {
    const value = await pi.handlers[name][0](...args);
    returned.push(JSON.stringify(value ?? null));
    return value;
  };
  await handle("session_start", {}, fakeCtx({ cwd: worlds.session.cwd.work }));
  assert.match(pi.sent[0].message.content, /^Calmer is set up in this repository\./);
  for (const [label, command] of sendCalls(branch)) {
    const verdict = await handle("tool_call", bashCall(command, label), ctx);
    assert.equal(verdict?.block, true, label);
    assert.ok(verdict.reason.length > 0, label);
  }
  const patch = await handle("tool_result", textResult(`CANARY=${canary}`, { details: { env: canary } }), ctx);
  assert.notEqual(patch, undefined);
  await handle("input", { text: `use ${canary}` }, ctx);
  assertNoLeak([...returned, JSON.stringify(pi.sent), JSON.stringify(pi.userMessages), readTree(omp.home)].join("\n"), "the OMP handlers");
});

test("the inspector reports the value, its base64, its base64url form and its last 4 characters", () => {
  assert.deepEqual(leaksIn(`x ${canary} y`, canaryFragments), ["value", "last4"]);
  assert.deepEqual(leaksIn(canaryFragments.base64, canaryFragments), ["base64", "base64url"]);
  assert.deepEqual(leaksIn(canaryFragments.base64url, canaryFragments), ["base64url"]);
  assert.deepEqual(leaksIn(`ends ${canary.slice(-4)}`, canaryFragments), ["last4"]);
  assert.deepEqual(leaksIn("a clean line", canaryFragments), []);
  assert.deepEqual(leaksIn(branch, branchFragments), ["branch", "token", "c1"]);
  assert.deepEqual(leaksIn("branch \\u0085", branchFragments), ["c1Escaped"]);
});
