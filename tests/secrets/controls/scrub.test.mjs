import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { MAX_ROUNDS, scrubRules } from "../../tools/secrets/scrub.mjs";
import { selfHitIds } from "../../tools/secrets/sweep.mjs";
import { separateExamples } from "../../tools/secrets/separate.mjs";

const rule = (id, examples = [["abc1234", "5678"]]) => ({ id, source: id.split("/")[0], tier: 1, literals: ["abc"], regex: "abc[0-9]{8}", flags: "", examples });
const RULES = ["a/one", "a/two", "b/three"].map((id) => rule(id));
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

const shardText = (rules) => `${rules.map((item) => JSON.stringify(item)).join("\n")}\n`;

test("the scan reports the id of the shard line each hit falls on", async () => {
  const text = shardText(RULES);
  const scan = async (input) => ({ hits: input === text ? [{ line: 3 }, { line: 2 }, { line: 3 }] : [], complete: true });
  assert.deepEqual(await selfHitIds(scan, [text]), ["a/two", "b/three"]);
});

test("a part of an example that the rules match on its own is reported although its shard line is clean", async () => {
  const text = shardText([rule("a/one"), rule("a/two", [["abc1234", "tail5678"]])]);
  const scan = async (input) => ({ hits: input === "tail5678" ? [{ line: 1 }] : [], complete: true });
  assert.deepEqual(await selfHitIds(scan, [text]), ["a/two"]);
});

test("a part that only the block profile matches and a part that only the mask profile matches are both reported", async () => {
  const text = shardText([rule("a/one"), rule("a/two", [["abc1234", "tail5678"]]), rule("b/three", [["head9012", "5678"]])]);
  const seen = new Set();
  const scan = async (input, { profile }) => {
    seen.add(`${profile}:${input === text ? "text" : input}`);
    const hit = (profile === "mask" && input === "tail5678") || (profile === "block" && input === "head9012");
    return { hits: hit ? [{ line: 1 }] : [], complete: true };
  };
  assert.deepEqual(await selfHitIds(scan, [text]), ["a/two", "b/three"]);
  for (const profile of ["block", "mask"]) for (const target of ["text", "abc1234", "tail5678", "5678"]) assert.ok(seen.has(`${profile}:${target}`), `${profile}:${target}`);
});

test("a scan that does not finish is an error and never a clean result", async () => {
  await assert.rejects(selfHitIds(async () => ({ hits: [], complete: false }), [shardText(RULES)]), /did not finish/);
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
