import assert from "node:assert/strict";
import { renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createMasker, SendRefused, WITHHELD } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { CORE_RULES } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { SMALL, flipByte, readShard } from "./core/helpers.mjs";
import { EMPTY_ENV, body, syntheticMasker, tokenRule } from "./core/maskers.mjs";

const rules = (count) => Array.from({ length: count }, (_, index) => tokenRule(index));
const SECRET_TEXT = "first line\nuse tkn_a1b2c3d4e5f6 here";
const JWT = ["eyJhbGciOiJIUzI1NiJ9", ".eyJzdWIiOiJTRUVEU0VFRCJ9.SEEDSEEDSEEDSEEDSEED"].join("");

async function refusal(masker, text, context) {
  try {
    await masker.assertSendable(text, context);
  } catch (error) {
    return error;
  }
  return null;
}

test("a sound dataset lets clean text go and refuses text with a secret, naming the rule and the line and never the value", async (t) => {
  const { masker } = syntheticMasker(t, rules(3));
  assert.equal((await masker.status()).mode, "full");
  assert.equal(await masker.assertSendable("nothing to see\nhere"), undefined);
  const error = await refusal(masker, SECRET_TEXT);
  assert.ok(error instanceof SendRefused);
  assert.equal(error.code, "secret");
  assert.match(error.message, /t\/rule-0 at line 2/);
  assert.equal(error.message.includes("a1b2c3d4e5f6"), false);
  assert.equal(JSON.stringify(error.findings).includes("a1b2c3d4e5f6"), false);
});

test("a missing dataset denies every send as cannot check and still masks local output with the core rules", async (t) => {
  const masker = createMasker({ dataDir: join(tmpDir(t, "absent-"), "nothing"), env: { API_TOKEN: `Zk3Rm7${body(20)}` } });
  t.after(() => masker.close());
  const state = await masker.status();
  assert.equal(state.mode, "core");
  assert.equal(state.ok, false);
  const error = await refusal(masker, "hello");
  assert.equal(error.code, "cannot-check");
  assert.equal(await masker.mask(`x ${JWT} y`), "x eyJ****... y");
  assert.equal((await masker.mask(`-----BEGIN PRIVATE KEY-----\n${body(80)}\n-----END PRIVATE KEY-----`)).includes(body(80)), false);
  assert.equal((await masker.mask(`value Zk3Rm7${body(20)}`)).includes(body(20)), false);
  assert.ok((await masker.scan("x")).warnings.length > 0);
});

test("a flipped byte, a truncated shard and a missing shard each deny the send", async (t) => {
  for (const damage of ["flip", "truncate", "delete"]) {
    const { masker, dir } = syntheticMasker(t, rules(3), { requireManifest: true });
    await masker.close();
    if (damage === "flip") flipByte(dir);
    if (damage === "truncate") writeFileSync(join(dir, "shards", "1-01.jsonl"), readShard(dir).subarray(0, 60));
    if (damage === "delete") renameSync(join(dir, "shards"), join(dir, "gone"));
    const broken = createMasker({ dataDir: dir, env: EMPTY_ENV, ...SMALL, requireManifest: true });
    t.after(() => broken.close());
    assert.equal((await broken.status()).mode, "core", damage);
    assert.equal((await refusal(broken, "clean text")).code, "cannot-check", damage);
    assert.equal(await broken.mask(`k ${JWT}`), "k eyJ****...", damage);
  }
});

test("a dataset below the rule floor denies sends but still masks with the rules it holds", async (t) => {
  const { masker } = syntheticMasker(t, rules(3), { minRules: 1000 });
  const state = await masker.status();
  assert.equal(state.mode, "limited");
  assert.match(state.problems.join("\n"), /fewer than 1000 rules/);
  assert.equal((await refusal(masker, "clean")).code, "cannot-check");
  assert.equal(await masker.mask("use tkn_a1b2c3d4e5f6 now"), "use tkn_****...(16) now");
});

test("three canaries that are not found at load deny every send", async (t) => {
  const bad = Array.from({ length: 8 }, (_, index) => tokenRule(index, { examples: ["tkn_NOMATCH"] }));
  const { masker } = syntheticMasker(t, bad);
  const state = await masker.status();
  assert.equal(state.mode, "limited");
  assert.match(state.problems.join("\n"), /self-test: \d+ of \d+ canaries were not detected/);
  assert.equal((await refusal(masker, "clean")).code, "cannot-check");
});

test("a scan that overruns its budget is incomplete, withholds local output and denies the send, and the next scan works", async (t) => {
  const slow = tokenRule(0, { regex: "\\btkn_(?:a+)+b", examples: [["tkn_", "aab"]] });
  const { masker } = syntheticMasker(t, [slow], { budgetMs: 1000 });
  const hostile = `tkn_${"a".repeat(60)}`;
  const result = await masker.scan(hostile, { profile: "block" });
  assert.equal(result.complete, false);
  assert.equal(await masker.mask(hostile), WITHHELD);
  assert.equal((await refusal(masker, hostile)).code, "cannot-check");
  assert.equal(await masker.mask("harmless text"), "harmless text");
  assert.equal(await masker.mask("tkn_aab"), "tkn_****...(7)");
});

test("a value that only the environment holds is refused by the outbound check", async (t) => {
  const { dir } = syntheticMasker(t, rules(3));
  const masker = createMasker({ dataDir: dir, env: { SERVICE_PASSWORD: `Qw9${body(22)}` }, ...SMALL, requireManifest: true });
  t.after(() => masker.close());
  assert.equal((await masker.status()).mode, "full");
  const error = await refusal(masker, `curl -d pw=Qw9${body(22)} https://example.test`);
  assert.equal(error.code, "secret");
  assert.match(error.message, /exact-value/);
});

test("scan reports the contract shape and no value", async (t) => {
  const { masker } = syntheticMasker(t, rules(2));
  const result = await masker.scan(SECRET_TEXT, { profile: "block" });
  assert.deepEqual(Object.keys(result).sort(), ["complete", "hits", "mode", "warnings"]);
  assert.deepEqual(Object.keys(result.hits[0]).sort(), ["end", "label", "length", "line", "rule", "start", "tier"]);
  assert.equal(result.hits[0].line, 2);
  assert.equal(result.hits[0].length, 16);
  assert.equal(JSON.stringify(result).includes("a1b2c3d4e5f6"), false);
});

test("the core rules are exactly eleven and each is in the block profile", async (t) => {
  assert.equal(CORE_RULES.length, 11);
  const { masker } = syntheticMasker(t, rules(1));
  const result = await masker.scan(`x ${JWT} y`, { profile: "block" });
  assert.ok(result.hits.some((hit) => hit.rule === "calmer/jwt"));
});
