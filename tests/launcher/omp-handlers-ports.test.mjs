import assert from "node:assert/strict";
import { test } from "node:test";
import { UNCHECKED_RESULT, createHandlers } from "../../plugins/calmer/omp/handlers.js";
import { fakeCtx, textResult } from "./lib/omp-tree.mjs";

const mustNotRun = () => {
  throw new Error("this step must not run");
};

function handlersWith(portsOf) {
  return createHandlers({
    portsOf,
    runHook: mustNotRun,
    stamps: { pre: mustNotRun, doctor: mustNotRun, post: mustNotRun, failed: mustNotRun },
    maskHost: { run: mustNotRun, abandon: mustNotRun },
    escapeReason: (text) => text,
    fallback: () => undefined,
  });
}

test("a result is not shown when the ports cannot be built, and an error result stays an error", async () => {
  const handlers = handlersWith(() => {
    throw new Error("the account cannot be read");
  });
  const shown = await handlers.toolResult(textResult("a result that nobody checked"), fakeCtx());
  assert.equal(shown?.content[0].text, UNCHECKED_RESULT);
  assert.equal(shown?.isError, false);
  const failed = await handlers.toolResult(textResult("a result that nobody checked", { isError: true }), fakeCtx());
  assert.equal(failed?.content[0].text, UNCHECKED_RESULT);
  assert.equal(failed?.isError, true);
});

test("a result in a folder nobody set up passes untouched", async () => {
  const handlers = handlersWith(() => ({ account: "/calmer-no-such-account", home: null }));
  assert.equal(await handlers.toolResult(textResult("a plain result"), fakeCtx()), undefined);
});
