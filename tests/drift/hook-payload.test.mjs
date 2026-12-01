import assert from "node:assert/strict";
import { test } from "node:test";
import { DENIAL_REASON, missingKeys, payloadDenial, payloadFinding, payloadRow } from "../../plugins/calmer/skills/calmer/scripts/core/drift/hook-payload.mjs";

const rows = [
  { id: "claude.hook-payload", kind: "events", client: "claude", lock: true, events: { PreToolUse: ["cwd", "tool_name", "tool_input"], "PreToolUse:shell": ["tool_input.command"], SessionStart: ["cwd", "session_id"] } },
  { id: "omp.hook-payload", kind: "events", client: "omp", lock: true, events: { tool_call: ["toolName", "input"], "tool_call:shell": ["input.command"] } },
];
const call = { cwd: "/repo", tool_name: "Bash", tool_input: { command: "gh pr merge 5" } };

test("a complete message is ok", () => {
  assert.deepEqual(payloadFinding(rows, "claude", "PreToolUse", call, { shell: true }), { row: rows[0], status: "ok" });
});

test("a message without cwd is a broken lock row and a denial", () => {
  const { cwd, ...without } = call;
  const finding = payloadFinding(rows, "claude", "PreToolUse", without, { shell: true });
  assert.equal(finding.status, "broken");
  assert.equal(finding.row.lock, true);
  assert.match(finding.detail, /cwd/);
  assert.deepEqual(payloadDenial(finding), { decision: "deny", reason: DENIAL_REASON });
});

test("a shell call without a command is broken, and a call that is not a shell call needs none", () => {
  const noCommand = { ...call, tool_input: {} };
  assert.equal(payloadFinding(rows, "claude", "PreToolUse", noCommand, { shell: true }).status, "broken");
  assert.equal(payloadFinding(rows, "claude", "PreToolUse", noCommand).status, "ok");
});

test("an empty, null or non-existent value counts as missing, and zero does not", () => {
  for (const cwd of ["", null, undefined]) assert.deepEqual(missingKeys(rows, "claude", "PreToolUse", { ...call, cwd }), ["cwd"]);
  assert.deepEqual(missingKeys(rows, "claude", "SessionStart", { cwd: "/r", session_id: 0 }), []);
});

test("a message that is not an object lists everything as missing and names nothing it saw", () => {
  for (const payload of [null, undefined, "text", 5, []]) {
    const finding = payloadFinding(rows, "claude", "PreToolUse", payload);
    assert.equal(finding.status, "broken", String(payload));
  }
  assert.match(payloadFinding(rows, "claude", "PreToolUse", null).output, /nothing/);
});

test("the keys seen are listed in order, and values are never copied", () => {
  const finding = payloadFinding(rows, "claude", "PreToolUse", { zeta: "SECRET-VALUE", alpha: 1 });
  assert.equal(finding.output, "keys seen: alpha, zeta");
});

test("a client or an event without a row has nothing to check and is ok", () => {
  assert.equal(payloadFinding(rows, "codex", "PreToolUse", {}).status, "ok");
  assert.equal(payloadFinding(rows, "claude", "Unheard", {}).status, "ok");
  assert.equal(payloadRow(rows, "codex"), undefined);
});

test("the OMP shape is checked by its own names", () => {
  assert.equal(payloadFinding(rows, "omp", "tool_call", { toolName: "bash", input: { command: "ls" } }, { shell: true }).status, "ok");
  assert.equal(payloadFinding(rows, "omp", "tool_call", { toolName: "bash", input: {} }, { shell: true }).status, "broken");
});

test("an ok finding gives no denial", () => {
  assert.equal(payloadDenial({ status: "ok" }), null);
});
