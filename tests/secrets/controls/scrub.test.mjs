import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { MAX_ROUNDS, scrubRules } from "../../tools/secrets/scrub.mjs";
import { selfHitIds } from "../../tools/secrets/sweep.mjs";
import { separateExamples } from "../../tools/secrets/separate.mjs";

const rule = (id) => ({ id, source: id.split("/")[0], tier: 1, literals: ["abc"], regex: "abc[0-9]{8}", flags: "", examples: [["abc1234", "5678"]] });
const RULES = ["a/one", "a/two", "b/three"].map(rule);
const options = (selfHits) => ({ registry: {}, minRules: 0, selfHits });

test("a rule whose line is hit is dropped and the others are kept once the shards are clean", async () => {
  const rounds = [];
  const selfHits = async ({ dir }) => {
    const names = readdirSync(join(dir, "shards"));
    const ids = names.flatMap((name) => readFileSync(join(dir, "shards", name), "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line).id));
    rounds.push(ids);
    return ids.includes("a/two") ? ["a/two"] : [];
  };
  const result = await scrubRules(RULES, options(selfHits));
  assert.equal(result.clean, true);
  assert.deepEqual(result.kept.map((item) => item.id), ["a/one", "b/three"]);
  assert.deepEqual(result.dropped, [{ source: "a", id: "a/two" }]);
  assert.deepEqual(rounds, [["a/one", "a/two", "b/three"], ["a/one", "b/three"]]);
});

test("shards that are already clean drop nothing", async () => {
  const result = await scrubRules(RULES, options(async () => []));
  assert.deepEqual([result.clean, result.dropped, result.kept.length], [true, [], 3]);
});

test("a gate that keeps finding hits stops after the round limit and reports the set as not clean", async () => {
  let calls = 0;
  const result = await scrubRules(RULES, options(async () => (calls += 1, ["no/such-rule"])));
  assert.equal(result.clean, false);
  assert.equal(calls, MAX_ROUNDS + 1);
  assert.equal(result.kept.length, 3);
});

test("the scan reports the id of the shard line each hit falls on", async () => {
  const text = `${JSON.stringify(rule("a/one"))}\n${JSON.stringify(rule("a/two"))}\n${JSON.stringify(rule("b/three"))}\n`;
  const scan = async () => ({ hits: [{ line: 3 }, { line: 2 }, { line: 3 }] });
  assert.deepEqual(await selfHitIds(scan, [text]), ["a/two", "b/three"]);
});

test("a cut is also checked on the stored form, where the quotes and the comma between the halves can extend a match", () => {
  const wide = { id: "x/tok", source: "x", tier: 1, literals: ["tok_"], regex: '\\btok_[a-z",]{10,}\\b', flags: "", examples: ["tok_abcdefghij"] };
  const { kept, unsplittable } = separateExamples([wide]);
  assert.deepEqual(unsplittable, []);
  const [left, right] = kept[0].examples[0];
  assert.equal(left + right, "tok_abcdefghij");
  assert.ok(left.length < 4, left);
  assert.equal(new RegExp(wide.regex).test(JSON.stringify([left, right])), false);
});
