import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bashCall, fakeCtx, fakePi, makeAccount, makeTree, textResult } from "./lib/omp-tree.mjs";
import { HANG_GUARD_MS } from "./lib/sandbox.mjs";

const BROKEN = "Calmer's hook is broken: run `calmer doctor` in a terminal";
const TOO_SLOW = "Calmer could not check this call in time: it is too slow to check.";
const FORCED = "git push --force origin feature";

async function boot(t, { tree = makeTree(t), sandbox = makeAccount(t), tuning = {} } = {}) {
  const { createExtension } = await import(tree.url("omp/extension.js"));
  const failures = [];
  const hookUrl = tree.url("skills/calmer/scripts/clients/hook.mjs");
  const extension = createExtension({
    loadStageTwo: (options) => import(tree.url("omp/stage2.js")).then((module) => module.start({ ...options, account: sandbox.account, hookUrl, ...tuning })),
    onLoadFailure: async (error) => {
      failures.push(error);
      (await import(tree.url("omp/failure.js"))).recordLoadFailure({ account: sandbox.account });
    },
  });
  const pi = fakePi();
  const ready = extension(pi);
  await ready;
  const call = (event, ctx = fakeCtx()) => pi.handlers.tool_call[0](event, ctx);
  const result = (event, ctx = fakeCtx()) => pi.handlers.tool_result[0](event, ctx);
  return { tree, sandbox, pi, failures, call, result };
}

const stamps = (sandbox) => readdirSync(sandbox.state).filter((name) => !name.endsWith(".tmp")).sort();
const withoutDeadlines = (t) => t.mock.timers.enable({ apis: ["setTimeout"] });

test("the extension handles session_start, tool_call, tool_result and input and registers the tool_call handler first", async (t) => {
  const { pi } = await boot(t);
  assert.deepEqual(Object.keys(pi.handlers), ["tool_call", "tool_result", "session_start", "input"]);
  for (const name of Object.keys(pi.handlers)) assert.equal(pi.handlers[name].length, 1, name);
});

test("stage 1 denies a flagged call until stage 2 reports and lets every other call through", async (t) => {
  const tree = makeTree(t);
  const { createExtension } = await import(tree.url("omp/extension.js"));
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const extension = createExtension({ loadStageTwo: async () => { await gate; return { toolCall: async () => ({ block: true, reason: "stage 2" }) }; } });
  const pi = fakePi();
  const loading = extension(pi);
  const call = pi.handlers.tool_call[0];
  assert.deepEqual(await call(bashCall(FORCED)), { block: true, reason: BROKEN });
  assert.equal(await call(bashCall("ls -la")), undefined);
  assert.deepEqual(await call({ toolName: "eval", toolCallId: "e", input: { language: "js", code: `await sh("${FORCED}")` } }), { block: true, reason: BROKEN });
  assert.equal(await call({ toolName: "read", toolCallId: "r", input: { path: FORCED } }), undefined);
  assert.equal(await call({ toolName: "write", toolCallId: "w", input: { path: "a", content: FORCED } }), undefined);
  release();
  await loading;
  assert.deepEqual(await call(bashCall("ls")), { block: true, reason: "stage 2" });
});

test("an unparsable main extension leaves a forced push denied and ls allowed", async (t) => {
  const tree = makeTree(t);
  writeFileSync(join(tree.dir, "omp/stage2.js"), "export const broken = {{{;\n");
  const { call, failures, sandbox, pi } = await boot(t, { tree });
  assert.equal(failures.length, 1);
  assert.deepEqual(await call(bashCall(FORCED)), { block: true, reason: BROKEN });
  assert.equal(await call(bashCall("ls")), undefined);
  assert.match(readFileSync(join(sandbox.state, "hook-failed.omp"), "utf8"), /^\d+\n$/);
  const notes = [];
  await pi.handlers.session_start[0]({}, fakeCtx({ hasUI: true, ui: { notify: (...args) => notes.push(args) } }));
  assert.equal(notes.length, 1);
  assert.equal(notes[0][1], "error");
});

test("a corrupted shard at start blocks only what stage 1 flags", async (t) => {
  const tree = makeTree(t, { shard: "{ not json" });
  const { call, failures, sandbox } = await boot(t, { tree });
  assert.equal(failures.length, 1);
  assert.match(String(failures[0].message), /JSON/);
  assert.deepEqual(await call(bashCall(FORCED)), { block: true, reason: BROKEN });
  assert.equal(await call(bashCall("git status")), undefined);
  assert.equal(await call({ toolName: "write", toolCallId: "w", input: { path: "a", content: "x" } }), undefined);
  assert.ok(existsSync(join(sandbox.state, "hook-failed.omp")));
});

test("a plugin directory deleted after load changes nothing: judging and masking come from memory", async (t) => {
  const booted = await boot(t);
  booted.tree.remove();
  assert.equal(existsSync(booted.tree.dir), false);
  assert.deepEqual(await booted.call(bashCall(FORCED)), { block: true, reason: "locked by the fixture" });
  assert.equal(await booted.call(bashCall("ls")), undefined);
  const masked = await booted.result(textResult("key SECRET-TOKEN-1234 end"));
  assert.deepEqual(masked.content, [{ type: "text", text: "key [MASKED] end" }]);
  assert.ok(stamps(booted.sandbox).includes("hook-pre.omp"));
});

test("every tool is judged except the three read tools, and a tool that is new is judged from its first day", async (t) => {
  const { call } = await boot(t);
  const judged = async (toolName, input) => call({ toolName, toolCallId: "x", input });
  assert.deepEqual(await judged("mcp__server_new_tool", { command: FORCED }), { block: true, reason: "locked by the fixture" });
  assert.deepEqual(await judged("some_tool_of_next_year", { command: FORCED }), { block: true, reason: "locked by the fixture" });
  for (const name of ["read", "grep", "glob"]) assert.equal(await judged(name, { command: FORCED }), undefined, name);
});

test("an eval cell and a github call are judged by the command that was extracted", async (t) => {
  const { call } = await boot(t);
  assert.deepEqual(await call({ toolName: "eval", toolCallId: "e", input: { language: "js", code: `await sh("${FORCED}")` } }), { block: true, reason: "locked by the fixture" });
  assert.equal(await call({ toolName: "eval", toolCallId: "e", input: { language: "js", code: "1 + 1" } }), undefined);
  assert.deepEqual(await call({ toolName: "github", toolCallId: "g", input: { op: "pr_push", branch: "x", forceWithLease: true } }), { block: true, reason: "locked by the fixture" });
  assert.equal(await call({ toolName: "github", toolCallId: "g", input: { op: "pr_push", branch: "x" } }), undefined);
  assert.equal(await call({ toolName: "github", toolCallId: "g", input: { op: "search_code", query: FORCED } }), undefined);
});

test("stamps: an allow writes pre, a deny writes none, a doctor call writes the doctor stamp and a result writes post", async (t) => {
  const { call, result, sandbox } = await boot(t);
  await call(bashCall(FORCED));
  assert.deepEqual(stamps(sandbox), []);
  await call(bashCall("calmer doctor"));
  assert.deepEqual(stamps(sandbox), ["hook-doctor.omp"]);
  await call(bashCall("ls"));
  await result(textResult("fine"));
  assert.deepEqual(stamps(sandbox), ["hook-doctor.omp", "hook-post.omp", "hook-pre.omp"]);
});

test("a thrown error, a late answer and a garbled answer each block the call and write the failure stamp", async (t) => {
  const { call, sandbox } = await boot(t, { tuning: { watchdogMs: 150 } });
  for (const [toolName, reason] of [["boom", BROKEN], ["slow", TOO_SLOW], ["garbled", BROKEN]]) {
    assert.deepEqual(await call({ toolName, toolCallId: toolName, input: {} }), { block: true, reason }, toolName);
    assert.match(readFileSync(join(sandbox.state, "hook-failed.omp"), "utf8"), /^\d+\n$/);
  }
  assert.equal(stamps(sandbox).includes("hook-pre.omp"), false);
});

test("an event without a tool name blocks, and an ordinary call right after it still passes", async (t) => {
  const { call } = await boot(t);
  assert.deepEqual(await call({ toolCallId: "n", input: {} }), { block: true, reason: BROKEN });
  assert.equal(await call(bashCall("ls")), undefined);
});

test("an ask opens the confirmation with a ui, and it is a deny without one or when the owner declines", async (t) => {
  const { call } = await boot(t);
  const asked = [];
  const ui = (answer) => ({ hasUI: true, ui: { confirm: async (...args) => { asked.push(args); return answer; } } });
  assert.equal(await call(bashCall("gh pr merge 5"), fakeCtx(ui(true))), undefined);
  assert.deepEqual(asked, [["Calmer", "merge needs the owner"]]);
  assert.deepEqual(await call(bashCall("gh pr merge 5"), fakeCtx(ui(false))), { block: true, reason: "Calmer: the owner declined this call" });
  assert.deepEqual(await call(bashCall("gh pr merge 5"), fakeCtx({ hasUI: true, ui: { confirm: async () => { throw new Error("no ui"); } } })), { block: true, reason: "Calmer: the owner declined this call" });
  assert.deepEqual(await call(bashCall("gh pr merge 5")), { block: true, reason: "merge needs the owner: run it in a terminal" });
});

test("a reason cannot carry a control character or a line break to the model", async (t) => {
  const { call } = await boot(t);
  const { reason } = await call({ toolName: "ctl", toolCallId: "c", input: {} });
  assert.equal(reason, "line\\u000abreak \\u001b[31m \\u00e9");
});

test("a secret in a result, in its details and in a failed call is replaced and the failure flag is kept", async (t) => {
  const { result } = await boot(t);
  const patch = await result(textResult("a SECRET-TOKEN-1234 b", { details: { trace: { script: "SECRET-TOKEN-1234" } } }));
  assert.deepEqual(patch, { content: [{ type: "text", text: "a [MASKED] b" }], details: {}, isError: false });
  const failed = await result(textResult("rejected SECRET-TOKEN-1234", { isError: true }));
  assert.equal(failed.isError, true);
  assert.deepEqual(failed.content, [{ type: "text", text: "rejected [MASKED]" }]);
  assert.equal(await result(textResult("nothing here")), undefined);
  assert.deepEqual((await result({ ...textResult("SECRET-TOKEN-1234"), toolName: "read" })).content, [{ type: "text", text: "[MASKED]" }]);
});

test("a result whose masking throws or hangs reaches the model as a placeholder, never as the original, and the next result is masked again", { timeout: HANG_GUARD_MS }, async (t) => {
  const { result, sandbox } = await boot(t, { tuning: { handlers: { resultDeadlineMs: 400 } } });
  for (const text of ["THROW", "HANG"]) {
    const patch = await result(textResult(text, { isError: true }));
    assert.equal(patch.isError, true);
    assert.match(patch.content[0].text, /could not check this result/);
    assert.deepEqual(patch.details, {});
    assert.ok(existsSync(join(sandbox.state, "hook-failed.omp")));
  }
  withoutDeadlines(t);
  assert.deepEqual((await result(textResult("SECRET-TOKEN-1234"))).content, [{ type: "text", text: "[MASKED]" }]);
  assert.ok(existsSync(join(sandbox.state, "hook-post.omp")));
});

test("without a sentinel nothing is judged, nothing is masked and nothing is written", async (t) => {
  const sandbox = makeAccount(t);
  const { call, result, pi } = await boot(t, { sandbox });
  const { rmSync } = await import("node:fs");
  rmSync(join(sandbox.account, ".calmer.configured"));
  assert.equal(await call(bashCall(FORCED)), undefined);
  assert.equal(await result(textResult("SECRET-TOKEN-1234")), undefined);
  assert.deepEqual(stamps(sandbox), []);
  await pi.handlers.session_start[0]({}, fakeCtx());
  assert.deepEqual(pi.sent, []);
});

test("the session banner is sent hidden for the next turn, and input sends it once more only when that failed", async (t) => {
  const { pi } = await boot(t);
  await pi.handlers.session_start[0]({}, fakeCtx());
  assert.deepEqual(pi.sent, [{ message: { customType: "calmer-session", content: "banner for s-1", display: false }, options: { deliverAs: "nextTurn" } }]);
  await pi.handlers.input[0]({ text: "hi" }, fakeCtx(), pi);
  assert.equal(pi.sent.length, 1);
  const flaky = await boot(t);
  let broken = true;
  flaky.pi.sendMessage = (message, options) => {
    if (broken) throw new Error("not ready");
    flaky.pi.sent.push({ message, options });
  };
  await flaky.pi.handlers.session_start[0]({}, fakeCtx());
  assert.equal(flaky.pi.sent.length, 0);
  broken = false;
  await flaky.pi.handlers.input[0]({ text: "hi" }, fakeCtx());
  await flaky.pi.handlers.input[0]({ text: "again" }, fakeCtx());
  assert.equal(flaky.pi.sent.length, 1);
});
