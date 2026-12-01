import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { start } from "../../plugins/calmer/omp/stage2.js";
import { bashCall, fakeCtx, makeAccount, textResult } from "./lib/omp-tree.mjs";

const TOKEN = `ghp_${"a1B2c3D4e5".repeat(4).slice(0, 36)}`;

async function realStage(t) {
  const sandbox = makeAccount(t);
  const stage = await start({ account: sandbox.account, cwd: sandbox.account, env: {}, fallback: () => undefined });
  t.after(() => stage.close());
  return { stage, sandbox };
}

test("the real hook allows ls, writes the pre stamp and denies the bare probe with its proof", async (t) => {
  const { stage, sandbox } = await realStage(t);
  assert.equal(await stage.toolCall(bashCall("ls -la", "p1"), fakeCtx({ cwd: sandbox.account })), undefined);
  assert.match(readFileSync(join(sandbox.state, "hook-pre.omp"), "utf8"), /^\d+\n$/);
  const denied = await stage.toolCall(bashCall("calmer probe", "p2"), fakeCtx({ cwd: sandbox.account }));
  assert.equal(denied.block, true);
  assert.match(denied.reason, /as designed/);
  assert.ok(existsSync(join(sandbox.state, "deny-proved.omp")));
});

test("the real masking worker replaces a token in content, in details and on a failed call", async (t) => {
  const { stage } = await realStage(t);
  const ctx = fakeCtx();
  const patch = await stage.toolResult(textResult(`key ${TOKEN} end`, { details: { trace: { script: TOKEN } } }), ctx);
  assert.equal(JSON.stringify(patch).includes(TOKEN), false);
  assert.equal(patch.isError, false);
  const failed = await stage.toolResult(textResult(`rejected ${TOKEN}`, { isError: true }), ctx);
  assert.equal(JSON.stringify(failed).includes(TOKEN), false);
  assert.equal(failed.isError, true);
  assert.equal(await stage.toolResult(textResult("plain output"), ctx), undefined);
});

test("the real hook produces the banner for a configured account only", async (t) => {
  const { stage } = await realStage(t);
  const sent = [];
  await stage.sessionStart({}, fakeCtx(), { sendMessage: (message, options) => sent.push({ message, options }) });
  assert.ok(sent.length <= 1);
  for (const entry of sent) assert.deepEqual(entry.options, { deliverAs: "nextTurn" });
});
