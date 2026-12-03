import assert from "node:assert/strict";
import { test } from "node:test";
import { createMasker } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { tmpDir } from "../../seams/lib/tmp.mjs";
import { SMALL, baseRule, writeDataset } from "./helpers.mjs";
import { EMPTY_ENV } from "./maskers.mjs";

const REGISTRY = { v: 1, prefixes: { "tkn_": "exact", "var_": "none" } };

const stopsShort = baseRule({ id: "t/short", regex: "tkn_[a-z0-9]{12}" });
const variable = baseRule({ id: "t/variable", prefix: "var_", literals: ["var_"], regex: "var_[a-z0-9]{10}" });

function maskerOf(t, rules) {
  const dir = writeDataset(tmpDir(t, "tail-"), { shards: { "1-01.jsonl": rules }, prefixes: REGISTRY });
  const masker = createMasker({ dataDir: dir, env: EMPTY_ENV, ...SMALL });
  t.after(() => masker.close());
  return masker;
}

test("a hit that stops inside a longer run of token characters masks the rest of the run", async (t) => {
  const masker = maskerOf(t, [stopsShort]);
  const masked = await masker.mask("x tkn_abcdefghijklMNOP_-9 y");
  assert.equal(masked, "x tkn_****...(23) y");
  assert.equal(masked.includes("MNOP"), false);
});

test("a variable token shows no length when its tail was masked too", async (t) => {
  const masker = maskerOf(t, [variable]);
  assert.equal(await masker.mask("k=var_abcdefghijXYZ12"), "k=var_****...");
});

test("the run ends at a character that is not part of a token", async (t) => {
  const masker = maskerOf(t, [stopsShort]);
  for (const after of [".json", "/next", "&a=1", ")", '"', " ", "\n"]) {
    assert.equal(await masker.mask(`tkn_abcdefghijkl${after}`), `tkn_****...(16)${after}`, JSON.stringify(after));
  }
});

test("two tokens with nothing between them are masked as one run", async (t) => {
  const masker = maskerOf(t, [stopsShort]);
  assert.equal(await masker.mask("tkn_abcdefghijkltkn_mnopqrstuvwx"), "tkn_****...(32)");
});

test("a text that was masked once is not changed by masking it again", async (t) => {
  const masker = maskerOf(t, [stopsShort, variable]);
  const once = await masker.mask("x tkn_abcdefghijklMNOP y var_abcdefghijXYZ12");
  assert.equal(await masker.mask(once), once);
});
