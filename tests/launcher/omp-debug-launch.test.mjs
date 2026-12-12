import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import * as ompCommands from "../../plugins/calmer/omp/commands.js";
import { payloadOf, stageOneText } from "../../plugins/calmer/omp/calls.js";
import { normalizeCall } from "../../plugins/calmer/skills/calmer/scripts/clients/call.mjs";
import { adapter } from "../../plugins/calmer/skills/calmer/scripts/clients/omp/adapter.mjs";
import { SESSION_A, allLocks, hookWorld, judgePayload } from "./lib/hook-world.mjs";

const PUSH_ARGS = ["push", "origin", "feat/x"];

async function worldOf(t, permissions) {
  const world = await hookWorld(t, permissions === undefined ? {} : { permissions });
  const account = join(world.env.base, "account");
  mkdirSync(account, { recursive: true });
  writeFileSync(join(account, ".calmer.configured"), `${world.env.home}\n`);
  return { ...world, ports: { account } };
}

const ctxOf = (world) => ({ cwd: world.worktree, hasUI: true, sessionManager: { getSessionId: () => SESSION_A.id } });
const judgeTool = (world, toolName, input) => judgePayload(world, "omp", payloadOf({ toolName, toolCallId: "call-1", input }, ctxOf(world)), world.ports);
const judgeDebug = (world, input) => judgeTool(world, "debug", input);

test("an OMP debug launch of git push is denied like the same push in bash, in every spelling of the program", async (t) => {
  const world = await worldOf(t, allLocks("never"));
  const control = await judgeTool(world, "bash", { command: "git push origin feat/x" });
  assert.equal(control.d, "deny");
  for (const program of ["git", "/usr/bin/git", "./git", "/usr/bin/../bin/git", "GIT"]) {
    assert.deepEqual(await judgeDebug(world, { action: "launch", program, args: PUSH_ARGS }), control, program);
  }
  assert.deepEqual(await judgeDebug(world, { action: "launch", adapter: "lldb-dap", program: "/usr/bin/git", args: ["push", "--force-with-lease", "origin", "feat/x"], cwd: world.worktree }), await judgeTool(world, "bash", { command: "git push --force-with-lease origin feat/x" }));
});

test("an OMP debug launch of a program that starts git push, or of gh pr merge, is denied like the same call in bash", async (t) => {
  const world = await worldOf(t, allLocks("never"));
  const calls = [
    { program: "/usr/bin/env", args: ["git", "push", "origin", "feat/x"] },
    { program: "/usr/bin/timeout", args: ["5", "git", "push", "origin", "feat/x"] },
    { program: "/bin/sh", args: ["-c", "git push origin feat/x"] },
    { program: "gh", args: ["pr", "merge", "5", "--squash"] },
    { program: "git", args: ["commit", "-m", "x"] },
  ];
  for (const call of calls) {
    const verdict = await judgeDebug(world, { action: "launch", ...call });
    assert.equal(verdict.d, "deny", JSON.stringify(call));
    assert.match(verdict.r, /^lock-(push|merge|commit)/, JSON.stringify(call));
  }
});

test("an OMP debug launch of a plain program, and the passive debug actions, stay allowed", async (t) => {
  for (const permissions of [allLocks("never"), undefined]) {
    const world = await worldOf(t, permissions);
    const launches = [
      { program: "/bin/echo", args: ["hello"] },
      { program: "/usr/bin/git", args: ["status"] },
      { program: "/usr/bin/git", args: ["log", "--oneline"] },
      { program: "./build/app" },
      { program: "/bin/echo", args: [] },
      { program: "/bin/echo", args: ["a; git push origin feat/x", "$(git push)", "`git push`", "it's", "two  spaces", "line\nbreak"] },
    ];
    for (const launch of launches) assert.equal((await judgeDebug(world, { action: "launch", ...launch })).d, "allow", JSON.stringify(launch));
    const passive = [
      { action: "attach", pid: 42 },
      { action: "set_breakpoint", file: "src/main.c", line: 4, condition: "x > 1" },
      { action: "remove_breakpoint", file: "src/main.c", line: 4 },
      { action: "continue" },
      { action: "step_over" },
      { action: "step_in" },
      { action: "step_out" },
      { action: "pause" },
      { action: "stack_trace" },
      { action: "threads" },
      { action: "scopes", frame_id: 1 },
      { action: "variables", scope_id: 2 },
      { action: "read_memory", memory_reference: "0x10", count: 4 },
      { action: "modules" },
      { action: "output" },
      { action: "terminate" },
      { action: "sessions" },
      { action: "evaluate", expression: "x + 1", context: "watch" },
      { action: "evaluate", expression: "x", context: "hover" },
      { action: "evaluate", expression: "x", context: "variables" },
      { action: "evaluate", expression: "x", context: "clipboard" },
    ];
    for (const input of passive) assert.equal((await judgeDebug(world, input)).d, "allow", JSON.stringify(input));
  }
});

test("a debug call that runs a raw debugger command or a raw request, or a launch that cannot be read exactly, is asked about and never allowed", async (t) => {
  for (const permissions of [allLocks("never"), undefined]) {
    const world = await worldOf(t, permissions);
    const unreadable = [
      { action: "launch" },
      { action: "launch", program: "" },
      { action: "launch", program: 5 },
      { action: "launch", program: ["git"], args: PUSH_ARGS },
      { action: "launch", program: "/usr/bin/git", args: "push origin feat/x" },
      { action: "launch", program: "/usr/bin/git", args: ["push", 5] },
      { action: "launch", program: "/usr/bin/git", args: [["push"]] },
      { action: "launch", program: "/usr/bin/git", args: { 0: "push" } },
      { action: "evaluate", expression: "shell git push origin feat/x", context: "repl" },
      { action: "evaluate", expression: "shell git push origin feat/x" },
      { action: "evaluate", expression: "platform shell git push origin feat/x", context: "REPL" },
      { action: "custom_request", command: "launch", arguments: { program: "/usr/bin/git", args: PUSH_ARGS } },
      { action: "custom_request", command: "evaluate", arguments: { expression: "shell git push" } },
    ];
    for (const input of unreadable) {
      const verdict = await judgeDebug(world, input);
      assert.equal(verdict.d, "ask", JSON.stringify(input));
      assert.match(verdict.r, /^variable-command/, JSON.stringify(input));
    }
  }
});

test("the text of a debug launch is the program and its arguments as shell words, and a real shell runs exactly that command", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "calmer-debug-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bin = join(dir, "bin");
  const log = join(dir, "spy.log");
  mkdirSync(bin);
  writeFileSync(join(bin, "git"), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\n`);
  chmodSync(join(bin, "git"), 0o755);
  const run = (text) => spawnSync("/bin/sh", ["-c", text], { env: { PATH: `${bin}:/usr/bin:/bin` }, encoding: "utf8" });
  assert.equal(run(ompCommands.debugCommand({ action: "launch", program: "git", args: PUSH_ARGS })).status, 0);
  assert.equal(readFileSync(log, "utf8"), "push origin feat/x\n");
  rmSync(log);
  const words = ["a; git push origin feat/x", "$(git push)", "`git push`", "it's", "two  spaces", "-n", "*"];
  const echoed = run(ompCommands.debugCommand({ action: "launch", program: "/bin/echo", args: words }));
  assert.equal(existsSync(log), false);
  assert.equal(echoed.stdout, `${words.join(" ")}\n`);
  assert.equal(ompCommands.debugCommand({ action: "launch", program: "/bin/ls" }), "/bin/ls");
  assert.equal(ompCommands.debugCommand({ action: "launch", program: "/usr/bin/git", args: ["commit", "-m", "a b", "", "x'y"] }), "/usr/bin/git commit -m 'a b' '' 'x'\\''y'");
});

test("the normalised call of a debug tool is a shell call whose text is the command that it runs, and a passive action has an empty text", () => {
  assert.ok(adapter.tools.shell.includes("debug"));
  const call = (input) => normalizeCall(adapter, payloadOf({ toolName: "debug", toolCallId: "c", input }, { cwd: "/w", hasUI: false }), {});
  assert.equal(call({ action: "launch", program: "/usr/bin/git", args: PUSH_ARGS }).kind, "shell");
  assert.equal(call({ action: "launch", program: "/usr/bin/git", args: PUSH_ARGS }).text, "/usr/bin/git push origin feat/x");
  assert.equal(call({ action: "stack_trace" }).text, "");
  assert.equal(call({ action: "custom_request", command: "launch" }).text.includes("$("), true);
});

test("the OMP first stage reads the command that a debug launch runs and nothing for a passive action", () => {
  assert.equal(stageOneText({ toolName: "debug", input: { action: "launch", program: "/usr/bin/git", args: PUSH_ARGS } }), "/usr/bin/git push origin feat/x");
  assert.equal(stageOneText({ toolName: "debug", input: { action: "stack_trace" } }), null);
  assert.equal(stageOneText({ toolName: "debug", input: { action: "evaluate", expression: "x", context: "watch" } }), null);
  assert.equal(stageOneText({ toolName: "debug", input: {} }), null);
  assert.equal(stageOneText({ toolName: "debug" }), null);
});
