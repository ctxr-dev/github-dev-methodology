import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { spawnSync } from "node:child_process";
import { normalizeCall } from "../../plugins/calmer/skills/calmer/scripts/clients/call.mjs";
import { ADAPTERS } from "../../plugins/calmer/skills/calmer/scripts/clients/detect.mjs";
import { BROKEN_REASON, WRAPPER_SHELL_TOOLS } from "../tools/gen/hook-wiring.mjs";
import { HANG_GUARD_MS, copyProduct, pointAtAccount } from "./lib/sandbox.mjs";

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
