import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { payloadOf as ompPayloadOf, stageOneText } from "../../plugins/calmer/omp/calls.js";
import { normalizeCall } from "../../plugins/calmer/skills/calmer/scripts/clients/call.mjs";
import { ADAPTERS } from "../../plugins/calmer/skills/calmer/scripts/clients/detect.mjs";
import { SESSION_A, allLocks, hookWorld, judgeCall, judgePayload } from "./lib/hook-world.mjs";

const PUSH = "git push origin feat/x";
const MERGE = "gh pr merge 5 --squash";
const NOT_TEXT = Object.freeze([["git", "push", "origin", "feat/x"], { run: PUSH }, 5, null, true, ""]);
const SHELL_TOOL = Object.freeze({ claude: "Bash", codex: "Bash", omp: "bash" });
const CLIENT_NAMES = Object.freeze(["claude", "codex", "omp"]);

async function neverWorld(t) {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const account = join(world.env.base, "account");
  mkdirSync(account, { recursive: true });
  writeFileSync(join(account, ".calmer.configured"), `${world.env.home}\n`);
  return { ...world, ports: { account } };
}

const protectedWrite = (world) => `echo x > ${join(world.env.home, "state", "switch.json")}`;
const ompContext = (world) => ({ cwd: world.worktree, hasUI: true, sessionManager: { getSessionId: () => SESSION_A.id } });
const ompJudge = (world, toolName, input) => judgePayload(world, "omp", ompPayloadOf({ toolName, toolCallId: "call-1", input }, ompContext(world)), world.ports);
const callOf = (world, client, tool, input) => (client === "omp" ? ompJudge(world, tool, input) : judgeCall(world, client, { tool, input }, { ports: world.ports }));
const kindOf = (client, tool, input) => normalizeCall(ADAPTERS[client], { tool_name: tool, tool_input: input, cwd: "/w" }).kind;

test("claude PowerShell and Monitor commands get the answer that Bash gets for the same text", async (t) => {
  const world = await neverWorld(t);
  for (const command of [PUSH, MERGE, protectedWrite(world), "git push --force-with-lease origin feat/x", "Get-ChildItem"]) {
    const expected = await callOf(world, "claude", "Bash", { command });
    assert.equal(expected.d, command === "Get-ChildItem" ? "allow" : "deny", command);
    for (const tool of ["PowerShell", "Monitor"]) assert.deepEqual(await callOf(world, "claude", tool, { command }), expected, `${tool}: ${command}`);
  }
});

test("an unknown tool that carries a command string gets the answer that Bash gets, for claude, codex and omp", async (t) => {
  const world = await neverWorld(t);
  for (const client of CLIENT_NAMES) {
    for (const command of [PUSH, MERGE, protectedWrite(world)]) {
      const expected = await callOf(world, client, SHELL_TOOL[client], { command });
      assert.equal(expected.d, "deny", `${client}: ${command}`);
      assert.deepEqual(await callOf(world, client, "Frobnicate", { command }), expected, `${client}: ${command}`);
    }
  }
});

test("an unknown tool whose command is not a string is denied, for claude, codex and omp", async (t) => {
  const world = await neverWorld(t);
  for (const client of CLIENT_NAMES) {
    for (const command of NOT_TEXT) assert.equal((await callOf(world, client, "Frobnicate", { command })).d, "deny", `${client}: ${JSON.stringify(command)}`);
    assert.equal((await callOf(world, client, client === "claude" ? "PowerShell" : "Frobnicate", { command: 5 })).d, "deny", client);
  }
});

test("a Monitor call that opens a WebSocket without a command, and an unknown tool without a command, are not shell calls", async (t) => {
  const world = await neverWorld(t);
  assert.equal((await callOf(world, "claude", "Monitor", { ws: { url: "wss://example.com/events" } })).d, "allow");
  assert.equal((await callOf(world, "claude", "BashOutput", { shell_id: "1" })).d, "allow");
  for (const client of CLIENT_NAMES) assert.equal((await callOf(world, client, "Frobnicate", { query: "x" })).d, "allow", client);
});

test("PowerShell text that the POSIX reader cannot parse is not allowed when it holds a locked command", async (t) => {
  const world = await neverWorld(t);
  for (const command of ["git push origin \"feat/x", "Write-Output 'unclosed; git push origin feat/x", "gh pr merge 5 --body 'unclosed"]) {
    for (const tool of ["PowerShell", "Monitor"]) assert.notEqual((await callOf(world, "claude", tool, { command })).d, "allow", `${tool}: ${command}`);
  }
  assert.equal((await callOf(world, "claude", "PowerShell", { command: "Write-Output 'unclosed" })).d, "allow");
});

test("the OMP github and gitlab tools are judged by the command that they run, and their reads stay allowed", async (t) => {
  const world = await neverWorld(t);
  const control = await ompJudge(world, "bash", { command: "git push origin 'feat/x'" });
  assert.equal(control.d, "deny");
  assert.deepEqual(await ompJudge(world, "github", { op: "pr_push", branch: "feat/x" }), control);
  assert.deepEqual(await ompJudge(world, "gitlab", { op: "mr_push", branch: "feat/x" }), control);
  for (const op of ["repo_view", "file_read", "issue_view", "mr_create", "mr_discussions", "search_mrs", "pipeline_view", "job_log", "ci_lint"]) {
    assert.equal((await ompJudge(world, "gitlab", { op })).d, "allow", op);
  }
});

test("calls are classified by tool name first and by a command field second", () => {
  assert.equal(kindOf("claude", "PowerShell", { command: "ls" }), "shell");
  assert.equal(kindOf("claude", "PowerShell", {}), "shell");
  assert.equal(kindOf("claude", "Monitor", { command: "tail -f log" }), "shell");
  assert.equal(kindOf("claude", "Monitor", { ws: { url: "wss://example.com" } }), "other");
  for (const client of CLIENT_NAMES) {
    assert.equal(kindOf(client, "Frobnicate", { command: "ls" }), "shell", client);
    assert.equal(kindOf(client, "Frobnicate", { command: 5 }), "shell", client);
    assert.equal(kindOf(client, "Frobnicate", { query: "x" }), "other", client);
    assert.equal(kindOf(client, "mcp__server__tool", { command: "ls" }), "mcp", client);
  }
  assert.equal(kindOf("claude", "Edit", { file_path: "/a", command: "x" }), "file");
  assert.equal(kindOf("claude", "Read", { file_path: "/a", command: "x" }), "read");
  assert.equal(kindOf("codex", "apply_patch", { command: "*** Begin Patch" }), "file");
  assert.equal(kindOf("omp", "gitlab", { op: "mr_push" }), "shell");
});

test("the OMP first stage reads the git push that a gitlab mr_push runs and nothing for a gitlab read", () => {
  assert.equal(stageOneText({ toolName: "gitlab", input: { op: "mr_push", forceWithLease: true } }), "git push --force-with-lease origin HEAD");
  assert.equal(stageOneText({ toolName: "gitlab", input: { op: "mr_discussions" } }), null);
  assert.equal(stageOneText({ toolName: "gitlab", input: { op: "constructor" } }), null);
  assert.equal(stageOneText({ toolName: "gitlab", input: {} }), null);
});
