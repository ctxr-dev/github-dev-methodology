import assert from "node:assert/strict";
import { test } from "node:test";
import { v0Masker } from "./maskers.mjs";
import { shippedExamples } from "./replacements.mjs";

const FOLLOWERS = Object.freeze([" next word", "\nnext line"]);
const VALUES_THAT_SPAN_WORDS = Object.freeze(["betterleaks/jwt-base64", "credsweeper/base64-private-key", "credsweeper/curl-options", "gitleaks/jwt-base64", "veles/http/cookie/re-2"]);

test("every shipped example keeps the word that follows it, except the rules whose value may run over spaces or lines", async (t) => {
  const masker = v0Masker(t);
  const lost = new Set();
  for (const example of shippedExamples()) {
    for (const follower of FOLLOWERS) {
      const masked = await masker.mask(`${example.text}${follower}`);
      if (!masked.endsWith(follower)) lost.add(example.id);
    }
  }
  assert.deepEqual([...lost].sort(), [...VALUES_THAT_SPAN_WORDS]);
});
