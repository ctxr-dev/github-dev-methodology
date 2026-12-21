import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { spawnSync } from "node:child_process";
import { FILE_TOOLS, READ_TOOLS } from "../../plugins/calmer/omp/calls.js";
import { createExtension, stageOneVerdict } from "../../plugins/calmer/omp/extension.js";
import { normalizeCall } from "../../plugins/calmer/skills/calmer/scripts/clients/call.mjs";
import { ADAPTERS } from "../../plugins/calmer/skills/calmer/scripts/clients/detect.mjs";
import { BROKEN_REASON, MCP_PREFIX, WRAPPER_SHELL_TOOLS, WRAPPER_SKIPPED_TOOLS } from "../tools/gen/hook-wiring.mjs";
import { HANG_GUARD_MS, copyProduct, pointAtAccount } from "./lib/sandbox.mjs";
import { fakePi } from "./lib/omp-tree.mjs";

const CLIENTS = [["claude", "hooks.json", "CLAUDE_PLUGIN_ROOT"], ["codex", "codex-hooks.json", "PLUGIN_ROOT"]];
const DENIED = `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"${BROKEN_REASON.replaceAll("'", "\\u0027")}"}}\n`;
const LISTED_COMMANDS = ["git push origin main", "gh pr merge 5 --squash"];
const COMMAND_FIELD_TOOLS = ["Monitor"];

let product;
before(() => {
  product = copyProduct();
  pointAtAccount(product.plugin, product.root);
  rmSync(join(product.plugin, "skills", "calmer", "scripts", "clients", "launcher.sh"));
});
after(() => product.drop());

const commandOf = (file) => JSON.parse(readFileSync(join(product.plugin, "hooks", file), "utf8")).hooks.PreToolUse[0].hooks[0].command;
const payload = (tool, command) => JSON.stringify({ session_id: "s", cwd: "/tmp", hook_event_name: "PreToolUse", tool_name: tool, tool_input: { command } });

function broken({ file, variable, tool, command }) {
  const env = { PATH: process.env.PATH, [variable]: product.plugin };
  const result = spawnSync("sh", ["-c", commandOf(file)], { input: payload(tool, command), encoding: "utf8", env, timeout: HANG_GUARD_MS });
  return [result.status, result.stdout];
}

const adapterShellTools = () => Object.values(ADAPTERS).flatMap((adapter) => adapter.tools.shell);

for (const [client, file, variable] of CLIENTS) {
  test(`${client}: with a broken launcher, every shell tool of every adapter and every command-field tool is denied for a listed command`, () => {
    for (const tool of [...adapterShellTools(), ...COMMAND_FIELD_TOOLS]) {
      for (const command of LISTED_COMMANDS) assert.deepEqual(broken({ file, variable, tool, command }), [0, DENIED], `${tool}: ${command}`);
    }
    for (const tool of ["PowerShell", "Monitor"]) assert.deepEqual(broken({ file, variable, tool, command: "ls -la" }), [0, ""], `${tool}: ls`);
  });
}

test("claude PowerShell and Monitor carrying git push through the broken launcher get the deny that Bash gets", () => {
  for (const tool of ["PowerShell", "Monitor"]) {
    assert.deepEqual(broken({ file: "hooks.json", variable: "CLAUDE_PLUGIN_ROOT", tool, command: "git push origin main" }), [0, DENIED], tool);
  }
});

test("the tools that the wrapper selects are the shell tools of the adapters plus the command-field tools, and the shipped files agree", () => {
  const expected = [...new Set([...adapterShellTools(), ...COMMAND_FIELD_TOOLS])].sort();
  assert.deepEqual([...WRAPPER_SHELL_TOOLS].sort(), expected);
  for (const [, file] of CLIENTS) {
    const text = commandOf(file);
    const found = text.match(/\\"tool_name\\" \*: \*\\"\(([^)]*)\)\\"/);
    assert.notEqual(found, null, file);
    assert.deepEqual(found[1].split("|").sort(), expected, file);
  }
});

test("each command-field tool is a shell call for the healthy hook, so the list cannot drift from the adapters spec", () => {
  for (const tool of COMMAND_FIELD_TOOLS) assert.equal(normalizeCall(ADAPTERS.claude, { tool_name: tool, tool_input: { command: "ls" }, cwd: "/w" }).kind, "shell", tool);
  for (const [client, adapter] of Object.entries(ADAPTERS)) {
    for (const tool of adapter.tools.shell) assert.equal(normalizeCall(adapter, { tool_name: tool, tool_input: { command: "ls" }, cwd: "/w" }).kind, "shell", `${client}: ${tool}`);
  }
});

const UNKNOWN_TOOL = "Frobnicate";
const PADDING = "x".repeat(6000);
const brokenInput = ({ file, variable, tool, input }) => {
  const env = { PATH: process.env.PATH, [variable]: product.plugin };
  const body = JSON.stringify({ session_id: "s", cwd: "/tmp", hook_event_name: "PreToolUse", tool_name: tool, tool_input: input });
  const result = spawnSync("sh", ["-c", commandOf(file)], { input: body, encoding: "utf8", env, timeout: HANG_GUARD_MS });
  return [result.status, result.stdout];
};

for (const [client, file, variable] of CLIENTS) {
  test(`${client}: with a broken launcher, a tool that no adapter lists is judged when its input has a command`, () => {
    for (const command of LISTED_COMMANDS) {
      assert.deepEqual(brokenInput({ file, variable, tool: UNKNOWN_TOOL, input: { command } }), [0, DENIED], command);
      assert.deepEqual(brokenInput({ file, variable, tool: UNKNOWN_TOOL, input: { description: PADDING, command } }), [0, DENIED], `padded: ${command}`);
    }
    assert.deepEqual(brokenInput({ file, variable, tool: UNKNOWN_TOOL, input: { command: "ls -la" } }), [0, ""], "ls");
  });

  test(`${client}: with a broken launcher, a tool without a command, a file tool, a read tool and an MCP tool are not judged`, () => {
    const push = LISTED_COMMANDS[0];
    for (const [tool, input] of [[UNKNOWN_TOOL, { note: push }], ["Edit", { file_path: "/tmp/x", command: push }], ["apply_patch", { command: push }], ["Read", { command: push }], ["mcp__x__y", { command: push }]]) {
      assert.deepEqual(brokenInput({ file, variable, tool, input }), [0, ""], tool);
    }
  });
}

const PUSH = LISTED_COMMANDS[0];
const COMMAND_CARRIERS = Object.freeze([
  ["debug", { action: "launch", command: PUSH }],
  ["debug", { action: "attach", pid: 1, command: PUSH }],
  ["debug", { action: "launch", program: "ls", command: PUSH }],
  [UNKNOWN_TOOL, { input: { command: PUSH } }],
  [UNKNOWN_TOOL, { options: { run: { command: PUSH } } }],
  [UNKNOWN_TOOL, { steps: [{ note: "x", command: PUSH }] }],
]);

for (const [client, file, variable] of CLIENTS) {
  test(`${client}: with a broken launcher, a command that stands anywhere in the input of a tool is judged, a debug call included`, () => {
    for (const [tool, input] of COMMAND_CARRIERS) assert.deepEqual(brokenInput({ file, variable, tool, input }), [0, DENIED], JSON.stringify([tool, input]));
    assert.deepEqual(brokenInput({ file, variable, tool: UNKNOWN_TOOL, input: { input: { command: "ls -la" } } }), [0, ""], "ls");
  });
}

const OMP_PUSH_INPUTS = Object.freeze({
  bash: { command: "git push origin main" },
  eval: { language: "js", code: "sh('git push origin main')" },
  github: { op: "pr_push" },
  gitlab: { op: "mr_push" },
  debug: { action: "launch", program: "git", args: ["push", "origin", "main"] },
});

test("the OMP first stage blocks a push from every shell tool of the OMP adapter, and the list of inputs here covers the adapter", () => {
  assert.deepEqual(Object.keys(OMP_PUSH_INPUTS).sort(), [...ADAPTERS.omp.tools.shell].sort());
  for (const [toolName, input] of Object.entries(OMP_PUSH_INPUTS)) assert.equal(stageOneVerdict({ toolName, input })?.block, true, toolName);
});

test("the OMP first stage judges a tool that no adapter lists when its input has a command, and leaves file, read and MCP tools alone", () => {
  assert.equal(stageOneVerdict({ toolName: UNKNOWN_TOOL, input: { command: "git push origin main" } })?.block, true);
  assert.equal(stageOneVerdict({ toolName: UNKNOWN_TOOL, input: { command: "ls -la" } }), undefined);
  for (const toolName of [...ADAPTERS.omp.tools.file, ...ADAPTERS.omp.tools.read, "mcp__x__y"]) assert.equal(stageOneVerdict({ toolName, input: { command: "git push origin main" } }), undefined, toolName);
});

function stageOneOnly() {
  const pi = fakePi();
  createExtension({ loadStageTwo: () => new Promise(() => {}) })(pi);
  return (toolName, input) => pi.handlers.tool_call[0]({ type: "tool_call", toolName, toolCallId: "c", input }, {});
}

test("the OMP first stage judges a command that stands anywhere in the input of a tool, a debug call included", () => {
  const call = stageOneOnly();
  for (const [toolName, input] of COMMAND_CARRIERS) assert.equal(call(toolName, input)?.block, true, JSON.stringify([toolName, input]));
});

test("the OMP first stage lets a debug call and a nested command that run nothing listed through, and still skips file, read and MCP tools", () => {
  const call = stageOneOnly();
  for (const [toolName, input] of [["debug", { action: "continue", command: "ls -la" }], ["debug", { action: "launch", program: "ls", args: ["-la"] }], [UNKNOWN_TOOL, { input: { command: "ls -la" } }]]) {
    assert.equal(call(toolName, input), undefined, JSON.stringify([toolName, input]));
  }
  for (const toolName of [...ADAPTERS.omp.tools.file, ...ADAPTERS.omp.tools.read, "mcp__x__y"]) assert.equal(call(toolName, { input: { command: PUSH } }), undefined, toolName);
});

test("the file and read tools that the OMP first stage skips are the file and read tools of the OMP adapter", () => {
  assert.deepEqual([...FILE_TOOLS].sort(), [...ADAPTERS.omp.tools.file].sort());
  assert.deepEqual([...READ_TOOLS].sort(), [...ADAPTERS.omp.tools.read].sort());
});

test("the shipped wrapper of each client skips exactly the file and read tools of the adapters and the MCP prefix", () => {
  const expected = [...new Set(Object.values(ADAPTERS).flatMap((adapter) => [...adapter.tools.file, ...adapter.tools.read]))].sort();
  assert.deepEqual([...WRAPPER_SKIPPED_TOOLS].sort(), expected);
  for (const [, file] of CLIENTS) {
    const found = commandOf(file).match(/\\"tool_name\\" \*: \*\\"\(([^)]*)\)\\"" && skip=1/);
    assert.notEqual(found, null, file);
    assert.deepEqual(found[1].split("|").filter((name) => !name.startsWith(MCP_PREFIX)).sort(), expected, file);
    assert.ok(found[1].split("|").includes(`${MCP_PREFIX}[^\\"]*`), file);
  }
});
