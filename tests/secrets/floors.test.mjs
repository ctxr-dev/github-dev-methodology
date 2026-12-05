import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { MIN_RULES, loadRules } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { passesFilters } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/engine.mjs";
import { DEFAULT_SEED, FAMILIES, checksumTail, crc32, generateCorpus, kindsOf } from "./corpus.mjs";
import { DATA_DIR, ROOT, v0Masker } from "./core/maskers.mjs";
import { SMALL } from "./core/helpers.mjs";

const SPEC_FLOORS = Object.freeze({ block: 0.85, mask: 0.96 });
const V0_FLOORS = Object.freeze({ block: 0.7, mask: 0.9 });
const MAX_FALSE_PER_MB = 3;
const SCANNED = ["plugins/calmer/skills/calmer/scripts", "docs"];
const SKIPPED = new Set(["node_modules", ".git", "rules-core.mjs"]);

const loaded = loadRules({ dir: DATA_DIR, ...SMALL });
const FLOORS = loaded.ruleCount >= MIN_RULES ? SPEC_FLOORS : V0_FLOORS;
const CORPUS = generateCorpus();

const found = (entry, hits) => hits.some((hit) => Math.min(hit.end, entry.end) - Math.max(hit.start, entry.start) >= (entry.end - entry.start) / 2);

async function rateOf(scan, profile, entries) {
  let detected = 0;
  for (const entry of entries) if (found(entry, (await scan(entry.text, { profile })).hits)) detected += 1;
  return detected / entries.length;
}

function* textFiles(dir) {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    if (SKIPPED.has(item.name)) continue;
    const path = join(dir, item.name);
    if (item.isDirectory()) yield* textFiles(path);
    else if (/\.(?:md|mjs|json|jsonl|txt)$/.test(item.name)) yield path;
  }
}

test("the corpus is the same for the same seed, differs for another and has valid checksum tails", () => {
  assert.deepEqual(generateCorpus({ seed: DEFAULT_SEED }), CORPUS);
  assert.notDeepEqual(generateCorpus({ seed: DEFAULT_SEED + 1 }), CORPUS);
  const classic = CORPUS.filter((entry) => entry.family.startsWith("github-") && entry.family !== "github-fine");
  assert.ok(classic.length >= 25);
  for (const entry of classic) {
    const secret = entry.text.slice(entry.start, entry.end);
    assert.equal(secret.length, 40);
    assert.equal(secret.slice(-6), checksumTail(secret.slice(4, -6)));
  }
  assert.equal(crc32("123456789"), 0xcbf43926);
});

test("the corpus has anchored, heuristic and uncovered families and no seed shaped like a stored example", () => {
  assert.ok(FAMILIES.length >= 40);
  for (const kind of ["covered", "heuristic", "uncovered"]) assert.ok(kindsOf(CORPUS, kind).length > 0, kind);
  for (const entry of CORPUS) assert.equal(entry.text.includes("SEED"), false);
});

function secretValue(rule, text) {
  const match = new RegExp(rule.regex, `${rule.flags}d`).exec(text);
  if (match === null) return null;
  const groups = match.indices.groups ?? {};
  const [from, to] = groups.secret ?? groups.lone ?? groups.value ?? groups.refine ?? match.indices[0];
  return text.slice(from, to);
}

function surroundings(rule, example) {
  if (rule.regex.includes("^")) return [example];
  const inside = example.includes("\n") ? `line before\n${example}\nline after\n` : `line before\nuse ${example} here\n`;
  return [example, inside];
}

test("every rule of the dataset hits its own examples in its profile unless its own value filters reject the example", async (t) => {
  const masker = v0Masker(t);
  assert.ok(loaded.rules.length >= 60);
  const filtered = new Set();
  for (const rule of loaded.rules) {
    const profile = rule.kind === "contextual" ? "mask" : "block";
    for (const example of rule.examples) {
      for (const text of surroundings(rule, example)) {
        const { hits } = await masker.scan(text, { profile });
        if (hits.some((hit) => hit.rule === rule.id)) continue;
        const value = secretValue(rule, text);
        assert.ok(value !== null && !passesFilters(rule, value), `${rule.id} misses its example in ${profile}: ${JSON.stringify(text.slice(0, 80))}`);
        filtered.add(rule.id);
      }
    }
  }
  assert.ok(filtered.size <= loaded.rules.length / 10, `${filtered.size} of ${loaded.rules.length} rules have an example that their own value filters reject`);
});

test("the BLOCK profile finds at least its floor of the seeds and the MASK profile at least its own", async (t) => {
  const masker = v0Masker(t);
  const block = await rateOf(masker.scan, "block", CORPUS);
  const mask = await rateOf(masker.scan, "mask", CORPUS);
  assert.ok(block >= FLOORS.block, `BLOCK found ${block.toFixed(3)} of the seeds, the floor is ${FLOORS.block}`);
  assert.ok(mask >= FLOORS.mask, `MASK found ${mask.toFixed(3)} of the seeds, the floor is ${FLOORS.mask}`);
  assert.ok(mask >= block);
});

test("the spec floors are 85 and 96 percent and bind as soon as the dataset has the full rule count", () => {
  assert.deepEqual(SPEC_FLOORS, { block: 0.85, mask: 0.96 });
  assert.equal(MIN_RULES, 1000);
  assert.ok(FLOORS === SPEC_FLOORS || loaded.ruleCount < MIN_RULES);
});

test("a masker that returns its input finds nothing and fails both floors", async () => {
  const none = async () => ({ hits: [], complete: true });
  assert.ok((await rateOf(none, "block", CORPUS)) < FLOORS.block);
  assert.ok((await rateOf(none, "mask", CORPUS)) < FLOORS.mask);
});

test("the BLOCK profile has at most three false matches per megabyte over the repository's own files", async (t) => {
  const masker = v0Masker(t);
  let bytes = 0;
  const falseMatches = [];
  for (const root of SCANNED) {
    for (const path of textFiles(join(ROOT, root))) {
      const text = readFileSync(path, "utf8");
      bytes += text.length;
      const { hits } = await masker.scan(text, { profile: "block" });
      for (const hit of hits) if (!text.slice(hit.start, hit.end).includes("SEED")) falseMatches.push(`${relative(ROOT, path)}:${hit.line} ${hit.rule}`);
    }
  }
  const perMegabyte = falseMatches.length / (bytes / 1_000_000);
  assert.ok(bytes > 500_000, "the scan must cover real files");
  assert.ok(perMegabyte <= MAX_FALSE_PER_MB, `${perMegabyte.toFixed(2)} per MB: ${falseMatches.slice(0, 8).join("; ")}`);
});

test("the corpus bytes are pinned by a fixture so that a changed generator is noticed", () => {
  const fixture = JSON.parse(readFileSync(join(ROOT, "tests", "fixtures", "secrets", "corpus", "summary.json"), "utf8"));
  const hash = createHash("sha256");
  for (const entry of CORPUS) hash.update(`${entry.family}\n${entry.text}\n`);
  assert.deepEqual({ seed: DEFAULT_SEED, families: FAMILIES.length, entries: CORPUS.length, sha256: hash.digest("hex") }, { seed: fixture.seed, families: fixture.families, entries: fixture.entries, sha256: fixture.sha256 });
});
