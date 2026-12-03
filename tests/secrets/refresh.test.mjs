import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { MIN_RULES, loadRules } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { CONVERTED_SENTENCE, MAX_SHARD_LINES, parseGithubTypes, probeGithub } from "../tools/secrets/dataset.mjs";
import { RefreshError, runRefresh } from "../tools/secrets/refresh.mjs";
import { SELF_HIT } from "../tools/secrets/scrub.mjs";
import { falsePerMegabyte, recallOf, recallProblems, sweepRules, timeRegex } from "../tools/secrets/sweep.mjs";

const HANG_GUARD_MS = 10_000;
const patientFor = (ids) => (rule) => timeRegex(rule, ids.includes(rule.id) ? { limitMs: HANG_GUARD_MS } : {});
const SHA = "a".repeat(40);
const GOOD = { id: "Alpha Token", regex: "\\balp_[A-Za-z0-9]{12}\\b", examples: ["alp_SEEDabcdefgh"] };
const PASS = { measure: async () => ({ rates: { block: 1, mask: 1 }, falses: { perMb: 0, bytes: 1, hits: 0 } }) };
const KEEP_ALL = async (rules) => ({ kept: rules, slow: [] });

const source = (name = "alpha", extra = {}) => ({ name, spdx: "MIT", ref: SHA, files: ["rules.json"], ...extra });
const fetcher = (rulesByName, extraFiles = []) => async (entry) => ({
  spdx: "MIT",
  files: [{ path: "rules.json", text: JSON.stringify(rulesByName[entry.name] ?? []) }, ...extraFiles],
  licence: `licence of ${entry.name}`,
  notice: null,
});

function options(t, rulesByName, over = {}) {
  const outDir = tmpDir(t, "refresh-out-");
  writeFileSync(join(outDir, "prefixes.json"), `${JSON.stringify({ v: 1, prefixes: {} })}\n`);
  return { outDir, sources: [source()], fetchSource: fetcher(rulesByName), required: ["alpha"], limits: { minRules: 1 }, gates: PASS, sweep: KEEP_ALL, ...over };
}

test("a refresh writes shards, a manifest the loader accepts, notices and a diff report", async (t) => {
  const opts = options(t, { alpha: [GOOD] }, { sweep: undefined });
  const dataset = await runRefresh(opts);
  assert.deepEqual(Object.keys(dataset.shards), ["1-01.jsonl"]);
  const loaded = loadRules({ dir: opts.outDir, minRules: 1, requireManifest: true });
  assert.deepEqual(loaded.problems, []);
  const manifest = JSON.parse(readFileSync(join(opts.outDir, "manifest.json"), "utf8"));
  assert.equal(manifest.datasetSha256, loaded.digest);
  assert.deepEqual([manifest.ruleCount, manifest.requiredSources, manifest.sources[0].name, manifest.sources[0].spdx, manifest.sources[0].ref, manifest.sources[0].rules], [1, ["alpha"], "alpha", "MIT", SHA, 1]);
  assert.match(manifest.sources[0].sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(readdirSync(join(opts.outDir, "notices")).sort(), ["CONVERTED.txt", "MIT.txt", "alpha.LICENSE"]);
  assert.ok(readFileSync(join(opts.outDir, "notices", "CONVERTED.txt"), "utf8").includes(CONVERTED_SENTENCE));
  assert.match(dataset.report.sources[0], /^alpha: new source at aaaaaaa with 1 rules$/);
});

test("a manifest whose hash differs, or a shard that was edited, fails the loader", async (t) => {
  const opts = options(t, { alpha: [GOOD] });
  await runRefresh(opts);
  const path = join(opts.outDir, "manifest.json");
  const manifest = JSON.parse(readFileSync(path, "utf8"));
  writeFileSync(path, JSON.stringify({ ...manifest, datasetSha256: "0".repeat(64) }));
  assert.match(loadRules({ dir: opts.outDir, minRules: 1, requireManifest: true }).problems.join("\n"), /datasetSha256 does not match/);
  writeFileSync(path, JSON.stringify(manifest));
  const shard = join(opts.outDir, "shards", "1-01.jsonl");
  writeFileSync(shard, readFileSync(shard, "utf8").replace("alp_", "alq_"));
  assert.match(loadRules({ dir: opts.outDir, minRules: 1, requireManifest: true }).problems.join("\n"), /datasetSha256 does not match/);
});

test("a rule whose example misses after conversion is refused and named", async (t) => {
  const bad = { id: "bad", regex: "\\bbad_[0-9]{4}\\b", examples: ["bad_abcd"] };
  const dataset = await runRefresh(options(t, { alpha: [GOOD, bad] }));
  assert.equal(JSON.parse(dataset.shards["1-01.jsonl"].trim()).id, "alpha/alpha-token");
  assert.deepEqual(dataset.report.dropped.map((item) => [item.id, item.reason]), [["bad", "example 1 does not match after conversion"]]);
});

test("a rule with no example, no literal or a syntax the converter refuses is dropped", async (t) => {
  const rules = [
    { id: "noexample", regex: "\\bnoe_(?=x)[0-9]{4}\\b", examples: [] },
    { id: "noliteral", regex: "[a-z]{4}[0-9]{4}", examples: ["abcd1234"] },
    { id: "verb", regex: "abc(*FAIL)", examples: ["abc"] },
    GOOD,
    { ...GOOD, id: "alpha token" },
  ];
  const dataset = await runRefresh(options(t, { alpha: rules }));
  assert.deepEqual(dataset.report.dropped.map((item) => item.reason), ["a rule needs at least one example", "no literal of 3 to 64 printable characters", "a backtracking verb", "duplicate id"]);
});

test("a rule with no example gets one sampled from its own regex and the report counts both kinds", async (t) => {
  const sampled = { id: "sampled", regex: "\\bsmp_[0-9]{6}\\b", examples: [] };
  const dataset = await runRefresh(options(t, { alpha: [GOOD, sampled] }));
  const lines = dataset.shards["1-01.jsonl"].trim().split("\n").map((line) => JSON.parse(line));
  const rule = lines.find((line) => line.id === "alpha/sampled");
  assert.equal(rule.examples.length, 1);
  assert.ok(new RegExp(rule.regex).test(rule.examples[0].join("")));
  assert.deepEqual(dataset.report.counts, [{ name: "alpha", read: 2, converted: 2, kept: 2, upstream: 1, sampled: 1 }]);
  assert.deepEqual(dataset.manifest.sources.map((entry) => [entry.name, entry.read, entry.examples]), [["alpha", 2, { upstream: 1, sampled: 1 }]]);
});

test("a catastrophic pattern is dropped and the report names it", async (t) => {
  const evil = { id: "evil", regex: "(a+)+@@@@@@@@", examples: ["aaa@@@@@@@@"] };
  const dataset = await runRefresh(options(t, { alpha: [GOOD, evil] }, { sweep: undefined }));
  const slow = dataset.report.dropped.filter((item) => item.id === "alpha/evil");
  assert.equal(slow.length, 1);
  assert.match(slow[0].reason, /takes \d+ ms on 4 KB, the limit is 200 ms/);
  assert.ok(!dataset.shards["1-01.jsonl"].includes("evil"));
});

test("the sweep flags a hanging regex and passes a plain one", async () => {
  assert.equal((await timeRegex({ regex: "(a+)+@@@", flags: "" })).slow, true);
  assert.equal((await timeRegex({ regex: "\\bghp_[A-Za-z0-9]{36}\\b", flags: "" }, { limitMs: HANG_GUARD_MS })).slow, false);
  const result = await sweepRules([{ id: "x/slow", regex: "(a+)+@@@", flags: "" }, { id: "x/fast", regex: "abc", flags: "" }], { time: patientFor(["x/fast"]) });
  assert.deepEqual([result.kept.map((rule) => rule.id), result.slow.map((item) => item.id)], [["x/fast"], ["x/slow"]]);
});

test("the sweep also times a regex on its own example and on cuts of it", async () => {
  const rule = { regex: "\\bkey=(a+)+!", flags: "", examples: [`key=${"a".repeat(60)}!`] };
  assert.equal((await timeRegex({ regex: rule.regex, flags: "" }, { limitMs: HANG_GUARD_MS })).slow, false);
  assert.equal((await timeRegex(rule)).slow, true);
  assert.equal((await timeRegex({ ...rule, examples: [["key=", `${"a".repeat(60)}!`]] })).slow, true);
});

test("a set over 600 KB is refused and nothing is written", async (t) => {
  const pad = "A".repeat(220);
  const rules = Array.from({ length: 2400 }, (_, index) => ({ id: `r${index}`, regex: `\\bk${index}_[A-Za-z0-9]{20,}\\b`, examples: [`k${index}_${pad}`] }));
  const opts = options(t, { alpha: rules });
  await assert.rejects(() => runRefresh(opts), (error) => error instanceof RefreshError && /over the limit of 614400/.test(error.message));
  assert.equal(existsSync(join(opts.outDir, "manifest.json")), false);
});

test("shards hold at most 250 lines and a tier 2 rule goes to its own shard", async (t) => {
  const rules = Array.from({ length: 600 }, (_, index) => ({ id: `r${index}`, regex: `\\bq${index}_[0-9]{6}\\b`, examples: [`q${index}_123456`] }));
  rules.push({ id: "ctx", regex: "\\bctx=[A-Za-z0-9]{20}\\b", entropy: 3.5, examples: ["ctx=Ab1Cd2Ef3Gh4Ij5Kl6Mn"] });
  const dataset = await runRefresh(options(t, { alpha: rules }));
  assert.deepEqual(Object.keys(dataset.shards), ["1-01.jsonl", "1-02.jsonl", "1-03.jsonl", "2-01.jsonl"]);
  for (const text of Object.values(dataset.shards)) assert.ok(text.trim().split("\n").length <= MAX_SHARD_LINES);
  assert.deepEqual(JSON.parse(dataset.shards["2-01.jsonl"].trim()), { id: "alpha/ctx", source: "alpha", tier: 2, literals: ["ctx="], regex: "\\bctx=[A-Za-z0-9]{20}\\b", flags: "", examples: [["ctx=Ab", "1Cd2Ef3Gh4Ij5Kl6Mn"]], minEntropy: 3.5, minLength: 16 });
  assert.ok(Object.values(dataset.shards).every((text) => text.split("\n").filter(Boolean).every((line) => JSON.parse(line).examples.every((example) => Array.isArray(example) && example.length === 2))));
});

test("a fetched script is never run and is listed as skipped", async (t) => {
  globalThis.__calmerRefreshRan = undefined;
  const script = { path: "evil.js", text: "globalThis.__calmerRefreshRan = true;" };
  const opts = options(t, { alpha: [GOOD] }, { fetchSource: fetcher({ alpha: [GOOD] }, [script]) });
  const dataset = await runRefresh(opts);
  assert.equal(globalThis.__calmerRefreshRan, undefined);
  assert.deepEqual(dataset.report.skipped, ["alpha: evil.js"]);
});

test("a source that is not pinned by a full commit SHA, and a missing required source, are refused", async (t) => {
  await assert.rejects(() => runRefresh(options(t, {}, { sources: [source("alpha", { ref: "main" })] })), /full 40-character commit SHA/);
  await assert.rejects(() => runRefresh(options(t, { alpha: [GOOD] }, { required: ["alpha", "betterleaks"] })), /required sources are missing: betterleaks/);
});

test("the generated shards must match every example of dataset v0", async (t) => {
  const v0 = [{ id: "github-docs/x", examples: ["zzz_123456"] }];
  await assert.rejects(() => runRefresh(options(t, { alpha: [GOOD] }, { v0 })), /miss an example of dataset v0: github-docs\/x/);
  const covering = { id: "zzz", regex: "\\bzzz_[0-9]{6}\\b", examples: ["zzz_123456"] };
  await runRefresh(options(t, { alpha: [GOOD, covering] }, { v0 }));
});

test("a set below the recall floors or above the false-match limit is refused", async (t) => {
  const measure = (rates, falses) => ({ measure: async () => ({ rates, falses }) });
  await assert.rejects(() => runRefresh(options(t, { alpha: [GOOD] }, { gates: measure({ block: 0.5, mask: 1 }, { perMb: 0 }) })), /block recall is 0\.500, below the floor 0\.85/);
  await assert.rejects(() => runRefresh(options(t, { alpha: [GOOD] }, { gates: measure({ block: 1, mask: 1 }, { perMb: 4.2 }) })), /4\.20 false matches per MB over normal text, the limit is 3/);
});

test("a set with fewer than 1,000 rules fails the loader's own count, so refresh refuses it by default", async (t) => {
  const opts = options(t, { alpha: [GOOD] }, { limits: {} });
  assert.equal(MIN_RULES, 1000);
  await assert.rejects(() => runRefresh(opts), RefreshError);
});

test("recall and false-match measures use the masker's scan and ignore SEED text", async () => {
  const entries = [{ text: "xx SECRET yy", start: 3, end: 9 }, { text: "none", start: 0, end: 4 }];
  const scan = async (text) => ({ hits: text.includes("SECRET") ? [{ start: 3, end: 9 }] : [] });
  assert.deepEqual(await recallOf(scan, entries), { block: 0.5, mask: 0.5 });
  assert.deepEqual(recallProblems({ block: 0.9, mask: 0.9 }), ["mask recall is 0.900, below the floor 0.96"]);
  const falses = await falsePerMegabyte(async (text) => ({ hits: [{ start: 0, end: 4 }, { start: 5, end: 9 }] }), ["abcd SEED".padEnd(1_000_000, "x")]);
  assert.deepEqual([falses.hits, falses.perMb], [1, 1]);
});

test("GitHub's list is parsed by type id and compared as a drift probe only", () => {
  const ids = parseGithubTypes("- provider: A\n  secretType: alpha_token\n- provider: B\n  secret_type: 'beta_key'\n  other: x\n");
  assert.deepEqual(ids, ["alpha_token", "beta_key"]);
  assert.deepEqual(probeGithub(ids, [{ id: "alpha/alpha-token" }]), { types: 2, uncovered: ["beta_key"] });
});

test("a rule whose own shard line is matched by the shipped rules is dropped with its reason and the refresh goes on", async (t) => {
  const second = { id: "Beta Token", regex: "\\bbet_[A-Za-z0-9]{12}\\b", examples: ["bet_SEEDabcdefgh"] };
  const idsOf = (text) => text.split("\n").filter(Boolean).map((line) => JSON.parse(line).id);
  let first = null;
  const selfHits = async ({ dir }) => {
    const present = idsOf(readFileSync(join(dir, "shards", "1-01.jsonl"), "utf8"));
    first ??= present[0];
    return present.includes(first) ? [first] : [];
  };
  const dataset = await runRefresh(options(t, { alpha: [GOOD, second] }, { gates: { ...PASS, selfHits } }));
  assert.deepEqual(dataset.report.dropped.map((item) => [item.id, item.reason]), [[first, SELF_HIT]]);
  const left = idsOf(dataset.shards["1-01.jsonl"]);
  assert.equal(left.length, 1);
  assert.notEqual(left[0], first);
});
