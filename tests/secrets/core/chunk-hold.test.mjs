import assert from "node:assert/strict";
import { test } from "node:test";
import { HOLD } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { DEFAULT_WINDOW, windowOf } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { baseRule } from "./helpers.mjs";
import { body, syntheticMasker } from "./maskers.mjs";

const WIDE = 8000;
const wideRule = baseRule({ id: "t/wide", regex: `\\btkn_[A-Za-z0-9]{${WIDE}}\\b` });
const wideToken = () => `tkn_${body(WIDE)}`;

async function viaChunks(masker, chunks) {
  const stream = masker.createStream();
  const parts = [];
  for (const chunk of chunks) parts.push(await masker.mask(chunk, { stream }));
  parts.push(await masker.mask("", { stream, final: true }));
  return parts;
}

const probesOf = (text, size = 32, stride = 97) => {
  const probes = [];
  for (let at = 0; at + size <= text.length; at += stride) probes.push(text.slice(at, at + size));
  return probes;
};

test("the rule used here has a window wider than the default stream hold", () => {
  assert.ok(windowOf(wideRule.regex).after > HOLD);
  assert.ok(windowOf(wideRule.regex).after > DEFAULT_WINDOW.after);
});

test("a token that crosses a chunk boundary inside the hold zone is masked whole and no part of it is emitted in clear", async (t) => {
  const { masker } = syntheticMasker(t, [wideRule], { manifest: false });
  const token = wideToken();
  const text = `lead ${token} trail`;
  const whole = await masker.mask(text);
  assert.equal(whole.includes(token.slice(0, 40)), false);
  for (const head of [HOLD + 500, 6000, WIDE - 100]) {
    const parts = await viaChunks(masker, [text.slice(0, head), text.slice(head)]);
    const joined = parts.join("");
    assert.equal(joined, whole, `chunk boundary ${head} characters in`);
    for (const probe of probesOf(token.slice(4))) assert.equal(joined.includes(probe), false);
  }
});

test("the first chunk of a stream emits nothing while a wide-window token could still start in it", async (t) => {
  const { masker } = syntheticMasker(t, [wideRule], { manifest: false });
  const token = wideToken();
  const stream = masker.createStream();
  const first = await masker.mask(`lead ${token.slice(0, 6000)}`, { stream });
  assert.equal(first, "");
  assert.ok(stream.tail.startsWith("lead tkn_"));
});
