import assert from "node:assert/strict";
import { test } from "node:test";
import { createMasker, genericToken } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { tmpDir } from "../../seams/lib/tmp.mjs";
import { SMALL, baseRule, writeDataset } from "./helpers.mjs";
import { EMPTY_ENV } from "./maskers.mjs";

const REGISTRY = { v: 1, prefixes: { "tkn_": "exact", "tkn_a": "exact", "var_": "none" } };
const TOKEN = `tkn_${"abcdefghijkl"}`;
const MASKED = "tkn_****...(16)";

const plain = (id, overrides = {}) => baseRule({ id, prefix: undefined, ...overrides });
const tierTwo = (id, overrides = {}) => baseRule({ id, tier: 2, minEntropy: 0, minLength: 1, ...overrides });

function maskerOf(t, tierOne, tierTwoRules = []) {
  const shards = { "1-01.jsonl": tierOne };
  if (tierTwoRules.length > 0) shards["2-01.jsonl"] = tierTwoRules;
  const dir = writeDataset(tmpDir(t, "overlap-"), { shards, prefixes: REGISTRY });
  const masker = createMasker({ dataDir: dir, env: EMPTY_ENV, ...SMALL });
  t.after(() => masker.close());
  return masker;
}

const orders = (rules) => [rules, [...rules].reverse()];

test("rules that hit the same span: the one with a registered prefix names the token in any shard order", async (t) => {
  const rules = [plain("t/a-plain"), baseRule({ id: "t/b-prefixed" })];
  for (const order of orders(rules)) {
    const masker = maskerOf(t, order);
    assert.equal(await masker.mask(`x ${TOKEN} y`), `x ${MASKED} y`);
  }
});

const DELIMITED = "(?:^|[^a-z0-9_])(?<value>tkn_[a-z0-9]{12,})";

test("a wider span masks the whole token and keeps the prefix of the narrower prefixed rule", async (t) => {
  const rules = [baseRule({ id: "t/a-narrow", regex: "tkn_[a-z0-9]{12}" }), plain("t/b-wide", { regex: "tkn_[a-z0-9]{12,}" })];
  for (const order of orders(rules)) {
    const masker = maskerOf(t, order);
    const out = await masker.mask(`x ${TOKEN}9876 y`);
    assert.equal(out, "x tkn_****...(20) y");
    assert.equal(out.includes("9876"), false);
  }
});

test("a rule that names its secret group value leaves the delimiter in front of the token visible", async (t) => {
  const masker = maskerOf(t, [baseRule({ id: "t/a-delimited", regex: DELIMITED })]);
  assert.equal(await masker.mask(`KEY=${TOKEN}`), `KEY=${MASKED}`);
  assert.equal(await masker.mask(`x ${TOKEN} y`), `x ${MASKED} y`);
});

test("a wide delimited rule and a narrower prefixed rule mask the whole token under the prefix in any shard order", async (t) => {
  const rules = [plain("t/a-wide", { regex: DELIMITED }), baseRule({ id: "t/b-exact", regex: "tkn_[a-z0-9]{12}" })];
  for (const order of orders(rules)) {
    const masker = maskerOf(t, order);
    assert.equal(await masker.mask(`x ${TOKEN}m y`), "x tkn_****...(17) y");
    assert.equal(await masker.mask(`KEY=${TOKEN}m`), "KEY=tkn_****...(17)");
  }
});

test("on the same span and prefix state a tier 1 rule beats a tier 2 rule whatever their ids", async (t) => {
  const tierOne = [baseRule({ id: "t/z-tier-one" })];
  const second = [tierTwo("t/a-tier-two", { prefix: "tkn_a", literals: ["tkn"] })];
  const masker = maskerOf(t, tierOne, second);
  assert.equal(await masker.mask(`x ${TOKEN} y`), `x ${MASKED} y`);
});

test("on the same span, prefix state and tier the lower rule id wins in any shard order", async (t) => {
  const rules = [baseRule({ id: "t/b-short" }), baseRule({ id: "t/a-long", prefix: "tkn_a" })];
  for (const order of orders(rules)) {
    const masker = maskerOf(t, order);
    assert.equal(await masker.mask(`x ${TOKEN} y`), "x tkn_a****...(16) y");
  }
});

test("hits that overlap in part are masked as one span with a generic token", async (t) => {
  const rules = [plain("t/a-front", { regex: "tkn_abcdef" }), plain("t/b-back", { regex: "cdefghijkl" })];
  for (const order of orders(rules)) {
    const masker = maskerOf(t, order);
    assert.equal(await masker.mask(`x ${TOKEN} y`), "x ****...(16) y");
  }
});

test("hits that only touch stay two spans", async (t) => {
  const rules = [plain("t/a-front", { literals: ["abc"], regex: "abc" }), plain("t/b-back", { literals: [".de"], regex: "\\.def" })];
  const masker = maskerOf(t, rules);
  assert.equal(await masker.mask("x abc.def y"), "x ****...(16)****...(16) y");
});

test("a hit that starts inside another one and reaches past it is masked up to its own end", async (t) => {
  const rules = [plain("t/a-front", { regex: "tkn_abc" }), plain("t/b-back", { literals: ["ef.g"], regex: "ef\\.ghijkl" })];
  for (const order of orders(rules)) {
    const masker = maskerOf(t, order);
    const masked = await masker.mask("x tkn_abcdef.ghijkl y");
    assert.equal(masked, `x ${genericToken(17)} y`);
    assert.equal(masked.includes("ghijkl"), false);
  }
});
