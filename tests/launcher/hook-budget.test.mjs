import assert from "node:assert/strict";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { ADAPTERS } from "../../plugins/calmer/skills/calmer/scripts/clients/detect.mjs";
import { oversizeAnswer } from "../../plugins/calmer/skills/calmer/scripts/clients/hook-process.mjs";
import { CALL_PATH_LIMIT, SHELL_TEXT_LIMIT } from "../../plugins/calmer/skills/calmer/scripts/clients/limits.mjs";
import { REASONS } from "../../plugins/calmer/skills/calmer/scripts/clients/reasons.mjs";
import { terminalReason } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lock-reasons.mjs";
import { DENIAL_REASON } from "../../plugins/calmer/skills/calmer/scripts/core/drift/hook-payload.mjs";
import { hookWorld } from "./lib/hook-world.mjs";
import { masker } from "./lib/secret-env.mjs";

const CLIENTS = ["claude", "codex", "omp"];
const SHELL_TOOL = { claude: "Bash", codex: "Bash", omp: "bash" };
const MODE = { claude: "default", codex: "bypassPermissions", omp: "default" };
const TOO_LARGE = { claude: "deny", codex: "deny", omp: "deny" };
const OVER_FILES = { claude: "ask", codex: "deny", omp: "ask" };
const FAST_MS = 3000;

function answerOf(world, client, toolInput, extra = {}) {
  const { env } = world;
  const payload = { session_id: "sess-1", cwd: world.worktree, permission_mode: MODE[client], hook_event_name: "PreToolUse", tool_name: SHELL_TOOL[client], tool_input: toolInput, tool_use_id: "call-1", ...extra };
  const ports = { account: env.home, home: env.home, exec: env.exec, now: () => env.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs", masker };
  return runHook({ client, event: "PreToolUse", payload, env: {}, ports });
}

async function timed(work) {
  const started = Date.now();
  const answer = await work();
  return { answer, ms: Date.now() - started };
}

test("a shell text over the limit is too large to check on every client, and a text of exactly the limit is judged", async (t) => {
  const world = await hookWorld(t);
  const exact = `echo ok${" ".repeat(SHELL_TEXT_LIMIT - "echo ok".length)}`;
  assert.equal(exact.length, SHELL_TEXT_LIMIT);
  for (const client of CLIENTS) {
    assert.deepEqual(await answerOf(world, client, { command: `${exact} ` }), { d: TOO_LARGE[client], r: REASONS.tooLarge }, client);
    assert.deepEqual(await answerOf(world, client, { command: exact }), { d: "allow" }, client);
  }
});

test("the worst inputs of the review are answered as too large in seconds, not judged", async (t) => {
  const world = await hookWorld(t);
  const backticks = `echo ${"`a` ".repeat(65_000)}`;
  const braces = `echo ${"{a,".repeat(300_000)}${"}".repeat(300_000)}`;
  for (const text of [backticks, braces]) {
    for (const client of CLIENTS) {
      const { answer, ms } = await timed(() => answerOf(world, client, { command: text }));
      assert.deepEqual(answer, { d: TOO_LARGE[client], r: REASONS.tooLarge }, client);
      assert.ok(ms < FAST_MS, `${client} answered in ${ms} ms`);
    }
  }
});

test("a patch that names more files than the limit is too large to check and a small patch is judged", async (t) => {
  const world = await hookWorld(t);
  const patchOf = (count) => ["*** Begin Patch", ...Array.from({ length: count }, (_, i) => `*** Add File: ${world.worktree}/f${i}.txt\n+x`), "*** End Patch"].join("\n");
  const over = await timed(() => answerOf(world, "codex", { command: patchOf(CALL_PATH_LIMIT + 1) }, { tool_name: "apply_patch" }));
  assert.deepEqual(over.answer, { d: "deny", r: REASONS.tooLarge });
  assert.ok(over.ms < FAST_MS, `answered in ${over.ms} ms`);
  assert.deepEqual(await answerOf(world, "codex", { command: patchOf(3) }, { tool_name: "apply_patch" }), { d: "allow" });
  assert.deepEqual(await answerOf(world, "codex", { command: patchOf(CALL_PATH_LIMIT) }, { tool_name: "apply_patch" }), { d: "allow" });
});

const NO_STRING_COMMAND = {
  "a command that is an array": { command: ["echo", "hi"] },
  "a command that is a number": { command: 5 },
  "a command that is null": { command: null },
  "a command that is an object": { command: { text: "echo hi" } },
  "a command that is missing": {},
  "an empty command": { command: "" },
  "a cmd field in place of the command": { cmd: "echo hi" },
  "a script field in place of the command": { script: "echo hi" },
  "an argv field in place of the command": { argv: ["echo", "hi"] },
  "a tool input that is null": null,
  "a tool input that is a string": "echo hi",
  "a tool input that is missing": undefined,
};

test("a shell call with no string command is denied with the same reason on every client", async (t) => {
  const world = await hookWorld(t);
  for (const [name, toolInput] of Object.entries(NO_STRING_COMMAND)) {
    for (const client of CLIENTS) assert.deepEqual(await answerOf(world, client, toolInput), { d: "deny", r: DENIAL_REASON }, `${client}: ${name}`);
  }
});

test("a call with no working folder is denied with the same reason on every client", async (t) => {
  const world = await hookWorld(t);
  for (const client of CLIENTS) {
    for (const cwd of [undefined, null, "", 5]) assert.deepEqual(await answerOf(world, client, { command: "echo hi" }, { cwd }), { d: "deny", r: DENIAL_REASON }, `${client}: ${String(cwd)}`);
  }
});

test("a well formed command is allowed on every client, and an OMP eval with no shell command inside is not refused", async (t) => {
  const world = await hookWorld(t);
  for (const client of CLIENTS) assert.deepEqual(await answerOf(world, client, { command: "echo hi" }), { d: "allow" }, client);
  assert.deepEqual(await answerOf(world, "omp", { code: "print(1)" }, { tool_name: "eval", command_text: "" }), { d: "allow" });
});

test("the limits are the measured ones: 60000 characters of shell text are judged and 70000 are too large", async (t) => {
  const world = await hookWorld(t);
  const textOf = (size) => `echo ok${" ".repeat(size - "echo ok".length)}`;
  for (const client of CLIENTS) {
    assert.deepEqual(await answerOf(world, client, { command: textOf(60_000) }), { d: "allow" }, client);
    assert.deepEqual(await answerOf(world, client, { command: textOf(70_000) }), { d: TOO_LARGE[client], r: REASONS.tooLarge }, client);
  }
});

test("the limits are the measured ones: a patch of 500 files is judged and a patch of 600 files is too large", async (t) => {
  const world = await hookWorld(t);
  const patchOf = (count) => ["*** Begin Patch", ...Array.from({ length: count }, (_, i) => `*** Add File: ${world.worktree}/f${i}.txt\n+x`), "*** End Patch"].join("\n");
  assert.equal(CALL_PATH_LIMIT, 512);
  assert.deepEqual(await answerOf(world, "codex", { command: patchOf(500) }, { tool_name: "apply_patch" }), { d: "allow" });
  assert.deepEqual(await answerOf(world, "codex", { command: patchOf(600) }, { tool_name: "apply_patch" }), { d: "deny", r: REASONS.tooLarge });
});

test("Claude in a mode that cannot ask is denied for a call that is too large, with the terminal reason", async (t) => {
  const world = await hookWorld(t);
  const paths = Array.from({ length: CALL_PATH_LIMIT + 1 }, (_, i) => `${world.worktree}/f${i}.txt`);
  const answer = await answerOf(world, "claude", { paths }, { permission_mode: "bypassPermissions", tool_name: "Frobnicate" });
  assert.deepEqual(answer, { d: "deny", r: terminalReason("too-large", "run this call without a check", "mode") });
});

test("an inline send body over the shell limit is denied on every client and in every mode of Claude, never asked", async (t) => {
  const world = await hookWorld(t);
  const command = `gh issue comment 5 -b "${"a".repeat(SHELL_TEXT_LIMIT)}"`;
  for (const client of CLIENTS) assert.deepEqual(await answerOf(world, client, { command }), { d: "deny", r: REASONS.tooLarge }, client);
  for (const mode of ["default", "acceptEdits", "bypassPermissions", "plan"]) {
    assert.deepEqual(await answerOf(world, "claude", { command }, { permission_mode: mode }), { d: "deny", r: REASONS.tooLarge }, mode);
  }
});

test("an input above the size limit is denied for every shell tool of every client, and any other tool keeps its ask", () => {
  const headOf = (tool, mode) => `{"session_id":"sess-1","permission_mode":"${mode}","tool_name":"${tool}","tool_input":{"command":"`;
  for (const client of CLIENTS) {
    for (const tool of ADAPTERS[client].tools.shell) assert.deepEqual(oversizeAnswer(client, headOf(tool, MODE[client])), { d: "deny", r: REASONS.tooLarge }, `${client} ${tool}`);
    assert.deepEqual(oversizeAnswer(client, headOf("Frobnicate", MODE[client])), { d: OVER_FILES[client], r: REASONS.tooLarge }, client);
  }
});
