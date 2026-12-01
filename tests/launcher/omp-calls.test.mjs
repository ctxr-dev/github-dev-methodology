import assert from "node:assert/strict";
import { test } from "node:test";
import { READ_TOOLS, isReadTool, payloadOf, resultPayloadOf, stageOneText } from "../../plugins/calmer/omp/calls.js";
import { adapter } from "../../plugins/calmer/skills/calmer/scripts/clients/omp/adapter.mjs";

const ctx = (extra = {}) => ({ cwd: "/work/proj", hasUI: false, sessionManager: { getSessionId: () => "session-1" }, ...extra });

test("exactly the three read tools are exempt and they are the ones that the adapter lists", () => {
  assert.deepEqual([...READ_TOOLS], ["read", "grep", "glob"]);
  assert.deepEqual([...adapter.tools.read], [...READ_TOOLS]);
  for (const name of READ_TOOLS) assert.equal(isReadTool(name), true, name);
  for (const name of ["bash", "edit", "write", "eval", "github", "mcp__x_y", "mcp__x_read", "task", "lsp", "ast_edit", "web_search", "find", "Read", ""]) assert.equal(isReadTool(name), false, name);
});

test("stage 1 gets the raw command of bash, the raw code of eval and the derived command of github", () => {
  assert.equal(stageOneText({ toolName: "bash", input: { command: "git push --force" } }), "git push --force");
  assert.equal(stageOneText({ toolName: "eval", input: { language: "js", code: "sh('git push --force')" } }), "sh('git push --force')");
  assert.equal(stageOneText({ toolName: "github", input: { op: "pr_push", forceWithLease: true } }), "git push --force-with-lease origin HEAD");
});

test("stage 1 gets nothing for a github read, a malformed shell call and every other tool", () => {
  assert.equal(stageOneText({ toolName: "github", input: { op: "repo_view" } }), null);
  assert.equal(stageOneText({ toolName: "bash", input: {} }), null);
  assert.equal(stageOneText({ toolName: "bash", input: { command: 5 } }), null);
  assert.equal(stageOneText({ toolName: "eval", input: { code: ["sh('ls')"] } }), null);
  assert.equal(stageOneText({ toolName: "edit", input: { path: "a", input: "git push --force" } }), null);
  assert.equal(stageOneText({ toolName: "mcp__s_t", input: { command: "git push --force" } }), null);
  assert.equal(stageOneText(undefined), null);
});

test("a bash call becomes the documented payload and keeps its input as delivered", () => {
  const event = { type: "tool_call", toolName: "bash", toolCallId: "c1", input: { command: "ls" } };
  assert.deepEqual(payloadOf(event, ctx()), { session_id: "session-1", cwd: "/work/proj", tool_name: "bash", tool_input: { command: "ls" }, tool_use_id: "c1", has_ui: false });
});

test("an eval call carries the sh commands that were found, and an empty text when none was", () => {
  const found = payloadOf({ toolName: "eval", toolCallId: "c2", input: { code: "sh('git push'); sh('ls')" } }, ctx());
  assert.equal(found.command_text, "git push\nls");
  assert.equal(found.tool_input.code, "sh('git push'); sh('ls')");
  assert.equal(payloadOf({ toolName: "eval", toolCallId: "c3", input: { code: "1 + 1" } }, ctx()).command_text, "");
});

test("a github call carries the command that it runs, and an empty text for a read", () => {
  assert.equal(payloadOf({ toolName: "github", toolCallId: "c4", input: { op: "pr_create", repo: "o/r" } }, ctx()).command_text, "gh pr create --repo 'o/r'");
  assert.equal(payloadOf({ toolName: "github", toolCallId: "c5", input: { op: "search_code", query: "x" } }, ctx()).command_text, "");
});

test("a file tool, an mcp tool and a tool that is new carry no command text", () => {
  for (const toolName of ["write", "edit", "mcp__server_tool", "task", "some_tool_of_next_year"]) {
    const payload = payloadOf({ toolName, toolCallId: "c6", input: { path: "/a" } }, ctx());
    assert.equal("command_text" in payload, false, toolName);
    assert.equal(payload.tool_name, toolName);
  }
});

test("the payload is built from a ui, an absent session manager and a missing input without throwing", () => {
  assert.equal(payloadOf({ toolName: "bash", input: { command: "ls" } }, ctx({ hasUI: true })).has_ui, true);
  assert.equal(payloadOf({ toolName: "bash", input: { command: "ls" } }, { cwd: "/x" }).session_id, null);
  assert.equal(payloadOf({ toolName: "bash", input: { command: "ls" } }, ctx({ sessionManager: { getSessionId: () => { throw new Error("gone"); } } })).session_id, null);
  assert.deepEqual(payloadOf({ toolName: "task" }, ctx()).tool_input, {});
});

test("an event without a tool name is refused so that the call is blocked and not waved through", () => {
  for (const event of [undefined, null, {}, { toolName: "" }, { toolName: 5 }]) assert.throws(() => payloadOf(event, ctx()), TypeError);
});

test("a result payload adds the response that the masking reads, with isError as a boolean", () => {
  const event = { type: "tool_result", toolName: "bash", toolCallId: "c7", input: { command: "ls" }, content: [{ type: "text", text: "a" }], details: { exitCode: 0 }, isError: false };
  const payload = resultPayloadOf(event, ctx());
  assert.deepEqual(payload.tool_response, { content: [{ type: "text", text: "a" }], details: { exitCode: 0 }, isError: false });
  assert.equal(payload.tool_use_id, "c7");
  assert.equal(resultPayloadOf({ ...event, isError: undefined }, ctx()).tool_response.isError, false);
  assert.equal(resultPayloadOf({ ...event, isError: true }, ctx()).tool_response.isError, true);
});
