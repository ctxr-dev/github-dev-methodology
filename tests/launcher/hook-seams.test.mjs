import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ADAPTERS } from "../../plugins/calmer/skills/calmer/scripts/clients/detect.mjs";
import { judgeWithin, oversizeAnswer } from "../../plugins/calmer/skills/calmer/scripts/clients/hook-process.mjs";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { lateResult } from "../../plugins/calmer/skills/calmer/scripts/clients/secret-hooks.mjs";
import { hookSwitches } from "../../plugins/calmer/skills/calmer/scripts/clients/switches.mjs";
import { nodePathFile } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { SEED } from "../seams/lib/masker.mjs";
import { SESSION_A, SESSION_B, fenceEnv } from "./lib/fence-env.mjs";
import { hookEnv } from "./lib/secret-env.mjs";

const MASKED = "ghp_****...(41)";

function portsOf(env, over = {}) {
  return { account: env.home, home: env.home, exec: env.exec, now: () => env.clock.now, switches: hookSwitches({ home: env.home }), script: "/p/scripts/calmer.mjs", ...over };
}

function editPayload(client, path, over = {}) {
  const tool = client === "omp" ? "edit" : "Edit";
  return { session_id: SESSION_A.id, cwd: over.cwd, tool_name: tool, tool_input: { file_path: path, old_string: "a", new_string: "b" }, tool_use_id: "u1", ...over };
}

test("an Edit of the main checkout while a lease is live is denied through runHook on Claude and OMP only", async (t) => {
  const env = fenceEnv(t);
  const own = await env.lease(SESSION_A, "ABC-1", "feat/abc-1");
  const main = realpathSync(env.repo);
  for (const client of ["claude", "omp"]) {
    const answer = await runHook({ client, event: "PreToolUse", payload: editPayload(client, join(main, "README.md"), { cwd: own }), env: {}, ports: portsOf(env) });
    assert.equal(answer.d, "deny", client);
    assert.match(answer.r, /fence-main-checkout/);
  }
  const codex = await runHook({ client: "codex", event: "PreToolUse", payload: { session_id: SESSION_A.id, cwd: own, tool_name: "apply_patch", tool_input: { command: `*** Begin Patch\n*** Update File: ${join(main, "README.md")}\n*** End Patch` }, tool_use_id: "u2" }, env: {}, ports: portsOf(env) });
  assert.equal(codex.d, "allow");
});

test("a subagent payload that carries the root session id passes the fence, another session is denied", async (t) => {
  const env = fenceEnv(t);
  const own = await env.lease(SESSION_A, "ABC-1", "feat/abc-1");
  const ours = await runHook({ client: "claude", event: "PreToolUse", payload: { ...editPayload("claude", join(own, "README.md"), { cwd: own }), agent_id: "sub-1" }, env: {}, ports: portsOf(env) });
  assert.equal(ours.d, "allow");
  const theirs = await runHook({ client: "claude", event: "PreToolUse", payload: editPayload("claude", join(own, "README.md"), { cwd: own, session_id: SESSION_B.id }), env: {}, ports: portsOf(env) });
  assert.equal(theirs.d, "deny");
  const unknown = await runHook({ client: "claude", event: "PreToolUse", payload: { ...editPayload("claude", join(own, "README.md"), { cwd: own }), session_id: undefined }, env: {}, ports: portsOf(env) });
  assert.equal(unknown.d, "deny");
});

test("the guard switch pauses the fence and the secrets switch pauses the secret hooks", async (t) => {
  const env = fenceEnv(t);
  const own = await env.lease(SESSION_A, "ABC-1", "feat/abc-1");
  const main = realpathSync(env.repo);
  const paused = { guard: { active: true, until: "x" }, secrets: { active: false, until: null } };
  const answer = await runHook({ client: "claude", event: "PreToolUse", payload: editPayload("claude", join(main, "README.md"), { cwd: own }), env: {}, ports: portsOf(env, { switches: paused }) });
  assert.equal(answer.d, "allow");
});

test("a Claude result with a seeded token is replaced through runHook and a Claude failed call is left as it is", async () => {
  const { home } = hookEnv();
  const ports = { account: home, home, now: Date.now, masker: hookEnv().ports.masker, switches: hookSwitches({ home }) };
  const response = { stdout: `token ${SEED} done`, stderr: "", interrupted: false, isImage: false };
  const post = await runHook({ client: "claude", event: "PostToolUse", payload: { tool_name: "Bash", tool_response: response, tool_use_id: "u" }, env: {}, ports });
  assert.equal(post.out.hookSpecificOutput.hookEventName, "PostToolUse");
  assert.equal(post.out.hookSpecificOutput.updatedToolOutput.stdout, `token ${MASKED} done`);
  const failed = await runHook({ client: "claude", event: "PostToolUseFailure", payload: { tool_name: "Bash", tool_response: response, tool_use_id: "u" }, env: {}, ports });
  assert.deepEqual(failed.out, {});
  const codex = await runHook({ client: "codex", event: "PostToolUse", payload: { tool_name: "Bash", tool_response: response, tool_use_id: "u" }, env: {}, ports });
  assert.deepEqual(codex.out, {});
});

test("an OMP failed call has its content, details and isError replaced through runHook (C106)", async () => {
  const { home, ports: base } = hookEnv();
  const ports = { account: home, home, now: Date.now, masker: base.masker, switches: hookSwitches({ home }) };
  const response = { content: [{ type: "text", text: `error: remote ${SEED}` }], details: { stderr: SEED }, isError: true };
  const answer = await runHook({ client: "omp", event: "PostToolUse", payload: { tool_name: "bash", tool_response: response, tool_use_id: "u" }, env: {}, ports });
  assert.equal(answer.out.isError, true);
  assert.equal(JSON.stringify(answer.out).includes(SEED), false);
  assert.match(answer.out.content[0].text, /ghp_\*\*\*\*/);
});

test("the secrets switch leaves a result unmasked", async () => {
  const { home, ports: base } = hookEnv();
  const switches = { guard: { active: false, until: null }, secrets: { active: true, until: "x" } };
  const response = { stdout: `token ${SEED}`, stderr: "", interrupted: false, isImage: false };
  const answer = await runHook({ client: "claude", event: "PostToolUse", payload: { tool_name: "Bash", tool_response: response, tool_use_id: "u" }, env: {}, ports: { account: home, home, now: Date.now, masker: base.masker, switches } });
  assert.deepEqual(answer.out, {});
});

test("a hook honours no CALMER_GUARD, CALMER_SECRETS or CALMER_HOME of its environment and takes its home from the sentinel (M141, M156)", async (t) => {
  const env = fenceEnv(t);
  const own = await env.lease(SESSION_A, "ABC-1", "feat/abc-1");
  const checkout = realpathSync(env.repo);
  const account = realpathSync(mkdtempSync(join(tmpdir(), "hook-account-")));
  writeFileSync(join(account, ".calmer.configured"), `${env.home}\n`);
  const hostile = { CALMER_GUARD: "off", CALMER_SECRETS: "off", CALMER_HOME: join(own, "nowhere"), HOME: own };
  const ports = { account, exec: env.exec, now: () => env.clock.now, script: "/p/scripts/calmer.mjs" };
  const answer = await runHook({ client: "claude", event: "PreToolUse", payload: editPayload("claude", join(checkout, "README.md"), { cwd: own }), env: hostile, ports });
  assert.equal(answer.d, "deny");
  assert.match(answer.r, /fence-main-checkout/);
});

test("a switch file on disk pauses the fence through runHook, and an expired one does not (C241, M141)", async (t) => {
  const env = fenceEnv(t);
  const own = await env.lease(SESSION_A, "ABC-1", "feat/abc-1");
  const target = join(realpathSync(env.repo), "README.md");
  const ports = { account: env.home, home: env.home, exec: env.exec, now: () => env.clock.now, script: "/p/scripts/calmer.mjs" };
  const answerWhenGuardEndsAt = async (until) => {
    writeFileSync(join(env.home, "state", "switch.json"), JSON.stringify({ v: 2, guard: { until: new Date(until).toISOString() } }));
    return runHook({ client: "claude", event: "PreToolUse", payload: editPayload("claude", target, { cwd: own }), env: {}, ports });
  };
  assert.equal((await answerWhenGuardEndsAt(env.clock.now + 3600 * 1000)).d, "allow");
  assert.equal((await answerWhenGuardEndsAt(env.clock.now - 3600 * 1000)).d, "deny");
});

test("a result is masked although the environment says CALMER_SECRETS=off or CALMER_GUARD=off (C238, M141)", async () => {
  const { home, ports: base } = hookEnv();
  const response = { stdout: `token ${SEED} done`, stderr: "", interrupted: false, isImage: false };
  const hostile = { CALMER_SECRETS: "off", CALMER_GUARD: "off" };
  const answer = await runHook({ client: "claude", event: "PostToolUse", payload: { tool_name: "Bash", tool_response: response, tool_use_id: "u" }, env: hostile, ports: { account: home, home, now: Date.now, masker: base.masker } });
  assert.equal(answer.out?.hookSpecificOutput?.updatedToolOutput?.stdout, `token ${MASKED} done`);
});

test("the hook writes no node record on any event, client or missing record (C192, M46)", async () => {
  const { home, ports: base } = hookEnv();
  mkdirSync(join(home, "state"), { recursive: true });
  const ports = { account: home, home, now: Date.now, masker: base.masker, script: "/p/scripts/calmer.mjs" };
  for (const client of ["claude", "codex", "omp"]) {
    for (const event of ["PreToolUse", "PostToolUse", "PostToolUseFailure", "SessionStart"]) {
      const payload = { session_id: "s1", cwd: home, tool_name: client === "omp" ? "bash" : "Bash", tool_input: { command: "ls" }, tool_response: "x", tool_use_id: "u" };
      await runHook({ client, event, payload, env: {}, ports });
      assert.equal(existsSync(nodePathFile(home)), false, `${client} ${event}`);
    }
  }
});

test("an oversized Claude payload under a mode that cannot show a question is denied with the terminal instruction (R1-01)", () => {
  const head = (mode) => `{"session_id":"s","tool_name":"mcp__x__y","permission_mode":"${mode}","tool_input":{`;
  assert.equal(oversizeAnswer("claude", head("default")).d, "ask");
  const found = oversizeAnswer("claude", head("bypassPermissions"));
  assert.equal(found.d, "deny");
  assert.match(found.r, /needs your yes/);
});

test("a result pass that never finishes fails closed through runHook, instead of answering with an empty unmasked output (R1-02)", async () => {
  const { home, ports: base } = hookEnv();
  const stuckMasker = { ...base.masker, mask: () => new Promise(() => {}) };
  const response = { stdout: `token ${SEED} done`, stderr: "", interrupted: false, isImage: false };
  const payload = { tool_name: "Bash", tool_response: response, tool_use_id: "u" };
  const ports = { account: home, home, now: Date.now, masker: stuckMasker, switches: hookSwitches({ home }) };
  const work = runHook({ client: "claude", event: "PostToolUse", payload, env: {}, ports });
  const late = { out: ADAPTERS.claude.resultOutput(lateResult({ client: "claude", event: "PostToolUse", payload }), "PostToolUse") };
  const answer = await judgeWithin(work, Date.now() + 10, late);
  const text = answer.out.hookSpecificOutput.updatedToolOutput.stdout;
  assert.ok(!text.includes(SEED));
  assert.notDeepEqual(answer.out, {});
});
