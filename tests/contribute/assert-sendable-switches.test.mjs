import assert from "node:assert/strict";
import { test } from "node:test";
import { MASKER, TOKEN } from "./lib/scan-masker.mjs";

const CONTEXT = Object.freeze({ repo: "ctxr-dev/calmer" });

test("the check that a text may be sent reads no switch of the hooks, so a token is refused while the variable is off", async (t) => {
  const saved = process.env.CALMER_SECRETS;
  process.env.CALMER_SECRETS = "off";
  t.after(() => (saved === undefined ? delete process.env.CALMER_SECRETS : (process.env.CALMER_SECRETS = saved)));
  await assert.rejects(MASKER.assertSendable(`a secret ${TOKEN}`, CONTEXT));
  await assert.doesNotReject(MASKER.assertSendable("a plain sentence", CONTEXT));
});
