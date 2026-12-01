import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { answerLine, escapeReason } from "../../plugins/calmer/skills/calmer/scripts/clients/answer.mjs";
import { ADAPTERS, detectClient } from "../../plugins/calmer/skills/calmer/scripts/clients/detect.mjs";
import { normalizeCall } from "../../plugins/calmer/skills/calmer/scripts/clients/call.mjs";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { oversizeAnswer, argsOf, judgeWithin } from "../../plugins/calmer/skills/calmer/scripts/clients/hook-process.mjs";
import { productionRegistry } from "../../plugins/calmer/skills/calmer/scripts/clients/registry.mjs";
import { hookSwitches } from "../../plugins/calmer/skills/calmer/scripts/clients/switches.mjs";
import { REASON_MAX } from "../../plugins/calmer/skills/calmer/scripts/core/launcher-contract.mjs";
import { CLIENT_FACTS } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";

let root;
before(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "hook-unit-")));
});
after(() => rmSync(root, { recursive: true, force: true }));

function homeWith(switchBody) {
  const home = join(root, `home-${Math.random().toString(36).slice(2, 8)}`);
  mkdirSync(join(home, "state"), { recursive: true });
  if (switchBody !== undefined) writeFileSync(join(home, "state", "switch.json"), typeof switchBody === "string" ? switchBody : JSON.stringify(switchBody));
  return home;
}

const hours = (count) => new Date(Date.now() + count * 3600 * 1000).toISOString();
const NOW = Date.now();

test("detect answers OMP when OMPCODE and CLAUDECODE are both set (M141 ground)", () => {
  assert.equal(detectClient({ OMPCODE: "1", CLAUDECODE: "1" }), "omp");
  assert.equal(detectClient({ PI_SESSION_ID: "x", CLAUDECODE: "1" }), "omp");
  assert.equal(detectClient({ CLAUDECODE: "1" }), "claude");
  assert.equal(detectClient({}, { turn_id: "t" }), "codex");
  assert.equal(detectClient({}), null);
});

test("every adapter equals its row of the signed exit table", () => {
  for (const [id, adapter] of Object.entries(ADAPTERS)) {
    assert.equal(adapter.denyForm, CLIENT_FACTS[id].denyForm);
    assert.deepEqual([adapter.shellKeepsCwd, adapter.payloadCwdFollows], [id === "claude", id === "claude"]);
  }
  assert.deepEqual(ADAPTERS.omp.tools.read, ["read", "grep", "glob"]);
});

test("the Codex session id comes from the payload and not from the environment", () => {
  assert.equal(ADAPTERS.codex.sessionOf({ session_id: "from-payload" }, { CODEX_THREAD_ID: "from-env" }), "from-payload");
});

test("the answer writer escapes everything outside printable ASCII and cannot forge a second answer", () => {
  const line = answerLine({ d: "deny", r: 'x\nEND\n{"d":"allow"} \u001b é 😀' });
  assert.equal(line.includes("\n"), false);
  assert.equal(/^[\x20-\x7e]*$/.test(line), true);
  assert.equal(JSON.parse(line).d, "deny");
  assert.equal(escapeReason("y".repeat(900)).length, REASON_MAX);
  assert.throws(() => answerLine({ d: "maybe" }));
  assert.throws(() => answerLine({ d: "deny" }));
});

test("the switch file is honoured only inside its end time, at most 24 hours ahead (C241)", () => {
  const active = hookSwitches({ home: homeWith({ v: 2, guard: { until: hours(1) } }), now: NOW });
  assert.equal(active.guard.active, true);
  assert.equal(active.secrets.active, false);
  for (const body of [{ v: 2, guard: { until: hours(-1) } }, { v: 2, guard: { until: hours(48) } }, "not json", { v: 2, guard: { until: hours(1) }, extra: 1 }, { v: 2, secrets: "soon" }]) {
    const found = hookSwitches({ home: homeWith(body), now: NOW });
    assert.deepEqual([found.guard.active, found.secrets.active], [false, false], JSON.stringify(body));
  }
  assert.equal(hookSwitches({ home: null }).guard.active, false);
});

test("a switch that ends between two calls stops at the next call", () => {
  const home = homeWith({ v: 2, secrets: { until: new Date(NOW + 1000).toISOString() } });
  assert.equal(hookSwitches({ home, now: NOW }).secrets.active, true);
  assert.equal(hookSwitches({ home, now: NOW + 2000 }).secrets.active, false);
});

test("the bare calmer probe is denied and records the proof; a decoy is not (C195, M31, M49)", async () => {
  const home = homeWith();
  const ports = { account: root, home, switches: hookSwitches({ home }), script: "/p/scripts/calmer.mjs" };
  const bare = await runHook({ client: "claude", event: "PreToolUse", payload: { tool_name: "Bash", tool_input: { command: "calmer probe" }, tool_use_id: "call-1", cwd: root }, env: {}, ports });
  assert.equal(bare.d, "deny");
  assert.equal(JSON.parse(readFileSync(join(home, "state", "deny-proved.claude"), "utf8")).call, "call-1");
  const long = await runHook({ client: "claude", event: "PreToolUse", payload: { tool_name: "Bash", tool_input: { command: "node /p/scripts/calmer.mjs probe" }, tool_use_id: "call-2", cwd: root }, env: {}, ports });
  assert.equal(long.d, "deny");
  for (const [index, decoy] of ["CALMER_HOME=/tmp/x calmer probe", "timeout 0.01 calmer probe", "calmer probe > /dev/null", "calmer probe && ls", "echo calmer probe; ls"].entries()) {
    rmSync(join(home, "state", "deny-proved.claude"), { force: true });
    await runHook({ client: "claude", event: "PreToolUse", payload: { tool_name: "Bash", tool_input: { command: decoy }, tool_use_id: `decoy-${index}`, cwd: root }, env: {}, ports });
    assert.equal(existsSync(join(home, "state", "deny-proved.claude")), false, decoy);
  }
});

test("a result for the denied probe writes deny-ignored and removes the proof (C137, C195, M49)", async () => {
  const home = homeWith();
  const ports = { account: root, home, switches: hookSwitches({ home }), script: "/p/scripts/calmer.mjs" };
  await runHook({ client: "codex", event: "PreToolUse", payload: { tool_name: "Bash", tool_input: { command: "calmer probe" }, tool_use_id: "call-9", cwd: root }, env: {}, ports });
  await runHook({ client: "codex", event: "PostToolUse", payload: { tool_name: "Bash", tool_input: { command: "calmer probe" }, tool_response: "ran", tool_use_id: "call-9" }, env: {}, ports });
  assert.equal(existsSync(join(home, "state", "deny-ignored.codex")), true);
  assert.equal(existsSync(join(home, "state", "deny-proved.codex")), false);
});

test("an obeyed probe leaves its proof and a result for another call changes nothing (C161)", async () => {
  const home = homeWith();
  const ports = { account: root, home, switches: hookSwitches({ home }), script: "/p/scripts/calmer.mjs" };
  await runHook({ client: "claude", event: "PreToolUse", payload: { tool_name: "Bash", tool_input: { command: "calmer probe" }, tool_use_id: "call-3", cwd: root }, env: {}, ports });
  await runHook({ client: "claude", event: "PostToolUse", payload: { tool_name: "Bash", tool_input: { command: "ls" }, tool_response: "x", tool_use_id: "other" }, env: {}, ports });
  assert.equal(existsSync(join(home, "state", "deny-proved.claude")), true);
  assert.equal(existsSync(join(home, "state", "deny-ignored.claude")), false);
});

test("no answer of any hook holds an updatedInput key (C166)", async () => {
  const home = homeWith();
  const ports = { account: root, home, switches: hookSwitches({ home }), script: "/p/scripts/calmer.mjs" };
  for (const client of ["claude", "codex", "omp"]) {
    const answer = await runHook({ client, event: "PreToolUse", payload: { tool_name: client === "omp" ? "bash" : "Bash", tool_input: { command: "ls" }, tool_use_id: "u", cwd: root }, env: {}, ports });
    assert.equal(JSON.stringify(answer).includes("updatedInput"), false);
  }
});

test("OMP judges every tool and only the three read tools pass unjudged (C97)", () => {
  const omp = ADAPTERS.omp;
  const kinds = Object.fromEntries(["bash", "edit", "write", "x_write_file", "mcp__s__t", "read", "grep", "glob", "find"].map((tool) => [tool, normalizeCall(omp, { tool_name: tool, tool_input: {} }).kind]));
  assert.deepEqual(kinds, { bash: "shell", edit: "file", write: "file", x_write_file: "other", mcp__s__t: "mcp", read: "read", grep: "read", glob: "read", find: "other" });
});

test("an input over the limit asks, Codex denies, and the read tools pass; a late judgement asks", async () => {
  const head = (tool) => `{"session_id":"s","tool_name":"${tool}","tool_input":{`;
  assert.deepEqual(oversizeAnswer("claude", head("mcp__x__y")).d, "ask");
  assert.equal(oversizeAnswer("codex", head("mcp__x__y")).d, "deny");
  assert.equal(oversizeAnswer("claude", head("Read")).d, "allow");
  assert.equal((await judgeWithin(new Promise(() => {}), Date.now() + 20, { d: "ask" })).d, "ask");
  assert.deepEqual(argsOf(["--client", "omp", "--event", "pre"]), { client: "omp", event: "PreToolUse" });
});

test("a hook whose home lookup throws takes the failure path and never falls back to HOME (C86)", async () => {
  const throwing = () => {
    throw new Error("no entry in the account database");
  };
  await assert.rejects(runHook({ client: "claude", event: "PreToolUse", payload: { tool_name: "Bash", tool_input: { command: "ls" } }, env: { HOME: "/tmp/h" }, ports: { account: undefined, home: undefined, switches: hookSwitches({ home: null }), accountFolderOverride: throwing } }).then(() => {
    throw new Error("the hook answered without an account");
  }), /./);
});

test("the production registry binds the change host and the work-items store to one transport", () => {
  const transport = Object.freeze({ id: "t" });
  const [host, store] = productionRegistry({ transport });
  assert.equal(host.id, "github");
  assert.equal(store.id, "github-issues");
  assert.throws(() => productionRegistry({}), /transport/);
  const made = store.create({ identity: { host: "github.com", owner: "o", repo: "r" } });
  assert.equal(made.id, "github-issues");
});

test("the account folder comes from the account database and not from HOME (C94)", async () => {
  const { accountFolder } = await import("../../plugins/calmer/skills/calmer/scripts/core/paths.mjs");
  const before = process.env.HOME;
  process.env.HOME = join(root, "elsewhere");
  try {
    assert.equal(accountFolder(), (await import("node:os")).userInfo().homedir);
  } finally {
    process.env.HOME = before;
  }
});
