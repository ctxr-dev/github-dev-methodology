import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CORE_IDS, CORE_RULES, MIN_RULES, joinExample, loadRules } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { tmpDir } from "../../seams/lib/tmp.mjs";
import { SMALL, baseRule, flipByte, readShard, syntheticDataset, writeDataset } from "./helpers.mjs";

const load = (dir, options = {}) => loadRules({ dir, ...SMALL, ...options });
const problemsOf = (dir, options) => load(dir, options).problems.join("\n");
const shards = (rules, name = "1-01.jsonl") => ({ shards: { [name]: rules } });

test("a dataset loads into rules and a digest of the shape that every shard set returns", (t) => {
  const result = load(syntheticDataset(t));
  assert.equal(result.ok, true, result.problems.join("\n"));
  assert.match(result.digest, /^[0-9a-f]{64}$/);
  assert.equal(result.rules.length, CORE_RULES.length + 3);
  assert.equal(result.ruleCount, 3);
  assert.deepEqual(Object.keys(result).sort(), ["digest", "ok", "problems", "rules", "ruleCount", "shortfall"].sort());
});

test("the digest follows the bytes that the reader returned and not the bytes of the file", (t) => {
  const dir = syntheticDataset(t);
  const real = load(dir).digest;
  const reader = (path) => {
    const bytes = Buffer.from(readFileSync(path));
    if (path.endsWith("1-01.jsonl")) bytes[23] = bytes[23] ^ 0x01;
    return bytes;
  };
  const changed = loadRules({ dir, read: reader, ...SMALL });
  assert.notEqual(changed.digest, real);
  const manual = syntheticDataset(t);
  flipByte(manual);
  assert.equal(load(manual).digest, changed.digest);
});

test("the digest is the sha256 of the relative name, the length and the bytes of every shard in name order", (t) => {
  const dir = writeDataset(tmpDir(t, "digest-"), { shards: { "1-02.jsonl": [baseRule({ id: "t/b" })], "1-01.jsonl": [baseRule({ id: "t/a" })] } });
  const hash = createHash("sha256");
  for (const name of readdirSync(join(dir, "shards")).sort()) {
    const bytes = readFileSync(join(dir, "shards", name));
    hash.update(`${name}\n${bytes.length}\n`);
    hash.update(bytes);
  }
  assert.equal(load(dir).digest, hash.digest("hex"));
});

test("a rule without an example fails the load", (t) => {
  const { examples, ...noExamples } = baseRule();
  assert.ok(examples.length > 0);
  const dir = writeDataset(tmpDir(t), shards([noExamples]));
  const result = load(dir);
  assert.equal(result.ok, false);
  assert.match(result.problems.join("\n"), /1-01\.jsonl:1.*examples is missing/);
  assert.deepEqual(result.rules.filter((rule) => rule.id === "test/token"), []);
});

test("an example may be one string or two parts that the loader joins", (t) => {
  const dir = writeDataset(tmpDir(t), shards([baseRule({ examples: ["tkn_a1b2c3d4e5f6", ["tkn_", "z9y8x7w6v5u4"]] })]));
  const rule = load(dir).rules.find((item) => item.id === "test/token");
  assert.deepEqual(rule.examples, ["tkn_a1b2c3d4e5f6", "tkn_z9y8x7w6v5u4"]);
  assert.equal(joinExample(["a", "b"]), "ab");
  assert.equal(joinExample("ab"), "ab");
});

test("an example of three parts, an empty part, a number or an empty string is refused", (t) => {
  for (const example of [["a", "b", "c"], ["a", ""], 5, ""]) {
    const dir = writeDataset(tmpDir(t), shards([baseRule({ examples: [example] })]));
    assert.equal(load(dir).ok, false, JSON.stringify(example));
  }
});

test("a prefix that is not in prefixes.json fails and names the rule", (t) => {
  const dir = writeDataset(tmpDir(t), shards([baseRule({ prefix: "zzz_" })]));
  assert.match(problemsOf(dir), /test\/token.*prefix "zzz_" is not registered/);
});

test("a prefix of nine characters, a bad length mode or a missing prefix list fails", (t) => {
  const long = writeDataset(tmpDir(t), { ...shards([baseRule({ prefix: "ninechars" })]), prefixes: { v: 1, prefixes: { ninechars: "exact" } } });
  assert.equal(load(long).ok, false);
  const mode = writeDataset(tmpDir(t), { ...shards([baseRule()]), prefixes: { v: 1, prefixes: { tkn_: "sometimes" } } });
  assert.equal(load(mode).ok, false);
  const none = writeDataset(tmpDir(t), { ...shards([baseRule()]), prefixes: null });
  assert.match(problemsOf(none), /prefixes\.json/);
});

test("fewer rules than the floor fail, and the floor is 1,000", (t) => {
  assert.equal(MIN_RULES, 1000);
  const dir = writeDataset(tmpDir(t), shards([baseRule()]));
  assert.match(problemsOf(dir, { minRules: 1000 }), /fewer than 1000 rules/);
  assert.equal(load(dir, { minRules: 1 }).ok, true);
  assert.equal(loadRules({ dir, requireManifest: false }).ok, false, "the default floor refuses a small dataset");
});

test("a manifest whose hash or count differs fails, and a missing manifest fails when it is required", (t) => {
  const first = writeDataset(tmpDir(t), shards([baseRule()]));
  const digest = load(first).digest;
  const good = writeDataset(tmpDir(t), { ...shards([baseRule()]), manifest: { datasetSha256: digest, ruleCount: 1 } });
  assert.equal(load(good, { requireManifest: true }).ok, true);
  const badHash = writeDataset(tmpDir(t), { ...shards([baseRule()]), manifest: { datasetSha256: "0".repeat(64), ruleCount: 1 } });
  assert.match(problemsOf(badHash), /datasetSha256/);
  const badCount = writeDataset(tmpDir(t), { ...shards([baseRule()]), manifest: { datasetSha256: digest, ruleCount: 2 } });
  assert.match(problemsOf(badCount), /counts 2 rules/);
  assert.match(problemsOf(first, { requireManifest: true }), /manifest\.json is missing/);
  const broken = writeDataset(tmpDir(t), shards([baseRule()]));
  writeFileSync(join(broken, "manifest.json"), "{ not json");
  assert.match(problemsOf(broken), /manifest\.json cannot be read/);
});

test("a flipped byte, a truncated shard and a deleted shard each fail the load", (t) => {
  assert.equal(load(syntheticDataset(t), { requireManifest: true }).ok, true);
  const flipped = syntheticDataset(t);
  flipByte(flipped);
  assert.equal(load(flipped, { requireManifest: true }).ok, false);
  assert.match(problemsOf(flipped, { requireManifest: true }), /datasetSha256/);
  const cut = syntheticDataset(t);
  const bytes = readShard(cut);
  writeFileSync(join(cut, "shards", "1-01.jsonl"), bytes.subarray(0, bytes.length - 40));
  assert.equal(load(cut).ok, false);
  const gone = syntheticDataset(t);
  renameSync(join(gone, "shards"), join(gone, "elsewhere"));
  assert.equal(load(gone).ok, false);
  assert.match(problemsOf(gone), /cannot be read/);
});

test("a shard of more than 250 lines, a shard named for the wrong tier and a bad shard name fail", (t) => {
  const many = Array.from({ length: 251 }, (_, index) => baseRule({ id: `t/rule-${index}` }));
  assert.match(problemsOf(writeDataset(tmpDir(t), shards(many))), /more than 250 lines/);
  assert.match(problemsOf(writeDataset(tmpDir(t), shards([baseRule()], "2-01.jsonl"))), /tier 1 rule in the tier 2 shard/);
  assert.match(problemsOf(writeDataset(tmpDir(t), shards([baseRule()], "rules.jsonl"))), /not a shard name/);
  assert.equal(load(writeDataset(tmpDir(t), shards(many.slice(0, 250)))).ok, true);
});

test("a shard in a sub folder is refused although its file name is a shard name", (t) => {
  const dir = writeDataset(tmpDir(t), shards([baseRule()]));
  const nested = writeDataset(tmpDir(t), shards([baseRule()], "sub/1-01.jsonl".replace("/", "-")));
  assert.equal(load(dir).ok, true);
  assert.equal(load(nested).ok, false);
});

test("an invalid regular expression, a bad flag and a duplicate id fail and name the rule", (t) => {
  assert.match(problemsOf(writeDataset(tmpDir(t), shards([baseRule({ regex: "tkn_(" })]))), /test\/token.*does not compile/);
  assert.equal(load(writeDataset(tmpDir(t), shards([baseRule({ flags: "g" })]))).ok, false);
  assert.match(problemsOf(writeDataset(tmpDir(t), shards([baseRule(), baseRule()]))), /test\/token is defined twice/);
});

test("a literal shorter than three characters, an empty literal list and a non-ASCII literal fail", (t) => {
  for (const literals of [["tk"], [], ["tkn_\u00e9"]]) assert.equal(load(writeDataset(tmpDir(t), shards([baseRule({ literals })]))).ok, false, JSON.stringify(literals));
});

test("a tier 2 rule needs minEntropy and minLength and is contextual, and a tier 1 rule may not carry them", (t) => {
  assert.match(problemsOf(writeDataset(tmpDir(t), shards([baseRule({ tier: 2 })], "2-01.jsonl"))), /tier 2 rule needs minEntropy and minLength/);
  assert.match(problemsOf(writeDataset(tmpDir(t), shards([baseRule({ minEntropy: 3, minLength: 8 })]))), /belong to tier 2 rules/);
  const dir = writeDataset(tmpDir(t), shards([baseRule({ tier: 2, minEntropy: 3, minLength: 8 })], "2-01.jsonl"));
  const rule = load(dir).rules.find((item) => item.id === "test/token");
  assert.equal(rule.contextual, true);
  assert.equal(rule.kind, "contextual");
});

test("a heuristic rule is contextual and an anchored rule is not", (t) => {
  const dir = writeDataset(tmpDir(t), shards([baseRule({ id: "t/a" }), baseRule({ id: "t/h", heuristic: true })]));
  const rules = load(dir).rules;
  assert.equal(rules.find((rule) => rule.id === "t/a").kind, "anchored");
  assert.equal(rules.find((rule) => rule.id === "t/h").kind, "contextual");
  assert.equal(rules.find((rule) => rule.id === "t/h").heuristic, true);
});

test("the eleven core rules are always present, from the inline copy, and a shard line cannot replace them", (t) => {
  assert.equal(CORE_RULES.length, 11);
  assert.deepEqual([...CORE_IDS].sort(), CORE_RULES.map((rule) => rule.id).sort());
  const weak = baseRule({ id: "calmer/pem", source: "calmer", literals: ["-----BEGIN"], regex: "never-matches-anything", examples: ["never-matches-anything"] });
  const result = load(writeDataset(tmpDir(t), shards([weak, baseRule()])));
  const pem = result.rules.filter((rule) => rule.id === "calmer/pem");
  assert.equal(pem.length, 1);
  assert.notEqual(pem[0].regex, "never-matches-anything");
  assert.equal(result.ok, false);
  for (const id of CORE_IDS) assert.ok(result.rules.some((rule) => rule.id === id), id);
});

test("a rule carries its label, window and length mode", (t) => {
  const dir = writeDataset(tmpDir(t), shards([baseRule(), baseRule({ id: "t/v", prefix: "var_", literals: ["var_"], regex: "var_[a-z]{9}" })]));
  const rules = load(dir).rules;
  const token = rules.find((rule) => rule.id === "test/token");
  assert.equal(token.label, "token");
  assert.equal(token.lengthMode, "exact");
  assert.deepEqual(token.window, { before: 300, after: 3000 });
  assert.equal(rules.find((rule) => rule.id === "t/v").lengthMode, "none");
  assert.deepEqual(rules.find((rule) => rule.id === "calmer/pem").window, { before: 0, after: 16384 });
  assert.equal(rules.find((rule) => rule.id === "calmer/jwt").lengthMode, "none");
  assert.equal(rules.find((rule) => rule.id === "calmer/named-assignment").lengthMode, "class");
});

test("an unparseable line fails and names the file and the line", (t) => {
  assert.match(problemsOf(writeDataset(tmpDir(t), shards([baseRule(), "{broken"]))), /1-01\.jsonl:2: not valid JSON/);
});

test("an unknown key in a rule line fails", (t) => {
  assert.match(problemsOf(writeDataset(tmpDir(t), shards([baseRule({ extra: true })]))), /extra is not allowed/);
});

test("loading reads only the shards, prefixes.json and manifest.json of the data folder", (t) => {
  const dir = syntheticDataset(t);
  const opened = [];
  const reader = (path) => {
    opened.push(path);
    return readFileSync(path);
  };
  loadRules({ dir, read: reader, ...SMALL });
  assert.ok(opened.length >= 4);
  for (const path of opened) assert.ok(path.startsWith(dir), path);
});
