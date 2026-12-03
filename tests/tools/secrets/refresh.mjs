import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createMasker } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { MIN_RULES, loadRules } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/rules-core.mjs";
import { REQUIRED_SOURCES } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { generateCorpus } from "../../secrets/corpus.mjs";
import { MAX_SET_BYTES, TOO_WIDE, buildManifest, buildNotices, buildShards, diffSources, fitLines, formatReport, probeGithub, shardBytes, sourceDigest, v0Misses } from "./dataset.mjs";
import { sampleFor } from "./examples.mjs";
import { requireAdmitted } from "./licence.mjs";
import { readerFor } from "./readers/index.mjs";
import { Dropped, originOf, toRule } from "./rules.mjs";
import { UNSPLITTABLE, separateExamples } from "./separate.mjs";
import { MAX_ROUNDS, SELF_HIT, scrubRules, writeCandidate } from "./scrub.mjs";
import { MAX_FALSE_PER_MB, RECALL_FLOORS, falsePerMegabyte, recallOf, recallProblems, selfHitIds, sweepRules } from "./sweep.mjs";

export const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
export const DATA_DIR = join(ROOT, "plugins", "calmer", "skills", "calmer", "assets", "data", "secrets");
export const DEFAULT_SOURCES = join(ROOT, "tests", "tools", "secrets", "sources.json");
const PINNED = /^[0-9a-f]{40}$/;
const SCANNED = ["plugins/calmer/skills/calmer/scripts", "docs"];
const SKIPPED = new Set(["node_modules", ".git"]);

export class RefreshError extends Error {
  constructor(problems) {
    super(problems.join("\n"));
    this.name = "RefreshError";
    this.problems = problems;
  }
}

function* textFiles(dir) {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    if (SKIPPED.has(item.name)) continue;
    const path = join(dir, item.name);
    if (item.isDirectory()) yield* textFiles(path);
    else if (/\.(?:md|mjs|json|jsonl|txt)$/.test(item.name)) yield readFileSync(path, "utf8");
  }
}

export const repoTexts = () => SCANNED.flatMap((dir) => [...textFiles(join(ROOT, dir))]);

export const defaultGates = {
  async measure({ dir, minRules, texts }) {
    const masker = createMasker({ dataDir: dir, env: {}, minRules, requireManifest: false });
    try {
      return { rates: await recallOf(masker.scan, generateCorpus()), falses: await falsePerMegabyte(masker.scan, texts()) };
    } finally {
      masker.close();
    }
  },
  async selfHits({ dir, minRules }) {
    const masker = createMasker({ dataDir: dir, env: {}, minRules, requireManifest: false });
    try {
      const own = readdirSync(join(dir, "shards")).sort().map((name) => readFileSync(join(dir, "shards", name), "utf8"));
      return await selfHitIds(masker.scan, own);
    } finally {
      masker.close();
    }
  },
};

function readFileRules(source, file) {
  const reader = readerFor(source.kind);
  if (reader === null) throw new RefreshError([`${source.name}: unknown source kind ${source.kind}`]);
  if (reader === readerFor() && !file.path.endsWith(".json")) return null;
  try {
    return reader(file.text, file.path);
  } catch {
    return null;
  }
}

function convertSource({ source, result }, registry, seen, report, origins) {
  const rules = [];
  const tally = { name: source.name, read: 0, converted: 0, kept: 0, upstream: 0, sampled: 0 };
  report.counts.push(tally);
  for (const file of result.files) {
    const raws = readFileRules(source, file);
    if (raws === null) {
      report.skipped.push(`${source.name}: ${file.path}`);
      continue;
    }
    for (const raw of raws) {
      tally.read += 1;
      try {
        const rule = toRule(source.name, raw, registry, sampleFor);
        if (seen.has(rule.id)) throw new Dropped("duplicate id");
        seen.add(rule.id);
        origins.set(rule.id, originOf(raw, rule));
        tally.converted += 1;
        rules.push(rule);
      } catch (error) {
        if (!(error instanceof Dropped)) throw error;
        report.dropped.push({ source: source.name, id: raw?.id ?? "?", reason: error.message });
      }
    }
  }
  return rules;
}

async function fetchAll(sources, fetchSource) {
  const fetched = [];
  for (const source of sources) {
    if (source.own !== true && !PINNED.test(source.ref ?? "")) throw new RefreshError([`${source.name}: the ref must be a full 40-character commit SHA`]);
    const result = await fetchSource(source);
    requireAdmitted({ name: source.name, spdx: result.spdx ?? source.spdx, declared: source.spdx });
    fetched.push({ source, result });
  }
  return fetched;
}

function measureProblems({ rates, falses }, limits) {
  const problems = recallProblems(rates, limits.floors);
  if (falses.perMb > limits.falseLimit) problems.push(`${falses.perMb.toFixed(2)} false matches per MB over normal text, the limit is ${limits.falseLimit}`);
  return problems;
}

export async function buildDataset({
  sources,
  fetchSource,
  now = new Date(),
  registry = {},
  v0 = [],
  previous = null,
  required = REQUIRED_SOURCES,
  limits = {},
  sweep = sweepRules,
  gates = defaultGates,
  texts = repoTexts,
  githubTypes = null,
}) {
  const bounds = { minRules: MIN_RULES, maxBytes: MAX_SET_BYTES, falseLimit: MAX_FALSE_PER_MB, floors: RECALL_FLOORS, ...limits };
  const fetched = await fetchAll(sources, fetchSource);
  const missing = required.filter((name) => !sources.some((source) => source.name === name));
  if (missing.length > 0) throw new RefreshError([`required sources are missing: ${missing.join(", ")}`]);
  const report = { sources: [], dropped: [], skipped: [], probe: null, counts: [] };
  const seen = new Set();
  const origins = new Map();
  const converted = fetched.flatMap((entry) => convertSource(entry, registry, seen, report, origins));
  const { kept: swept, slow } = await sweep(converted);
  for (const { id, ms } of slow) report.dropped.push({ source: id.split("/")[0], id, reason: `takes ${ms} ms on 4 KB, the limit is 200 ms` });
  const { kept: separated, resampled, unsplittable } = separateExamples(swept, sampleFor);
  for (const id of resampled) origins.set(id, "sampled");
  for (const { id, source } of unsplittable) report.dropped.push({ source, id, reason: UNSPLITTABLE });
  const { kept: fitted, tooWide } = fitLines(separated);
  for (const { id, source } of tooWide) report.dropped.push({ source, id, reason: TOO_WIDE });
  const scrubbed = await scrubRules(fitted, { registry, minRules: bounds.minRules, selfHits: gates.selfHits ?? (async () => []) });
  for (const { id, source } of scrubbed.dropped) report.dropped.push({ source, id, reason: SELF_HIT });
  const { kept } = scrubbed;
  const shards = buildShards(kept);
  const problems = [];
  if (!scrubbed.clean) problems.push(`the shipped rules still match the generated shards after ${MAX_ROUNDS} rounds of dropping the rules they match`);
  const missed = v0Misses(kept, v0);
  if (missed.length > 0) problems.push(`the generated shards miss an example of dataset v0: ${missed.join(", ")}`);
  if (shardBytes(shards) > bounds.maxBytes) problems.push(`the set holds ${shardBytes(shards)} bytes, over the limit of ${bounds.maxBytes}`);
  if (problems.length > 0) throw new RefreshError(problems);
  const dir = mkdtempSync(join(tmpdir(), "calmer-refresh-"));
  try {
    writeCandidate(dir, shards, registry);
    const loaded = loadRules({ dir, minRules: bounds.minRules, requireManifest: false });
    if (loaded.problems.length > 0) throw new RefreshError(loaded.problems);
    const measured = await gates.measure({ dir, minRules: bounds.minRules, texts });
    const failed = measureProblems(measured, bounds);
    if (failed.length > 0) throw new RefreshError(failed);
    const byName = new Map(report.counts.map((tally) => [tally.name, tally]));
    for (const rule of kept) {
      const tally = byName.get(rule.source);
      tally.kept += 1;
      tally[origins.get(rule.id)] += 1;
    }
    const listed = fetched.map(({ source, result }) => {
      const tally = byName.get(source.name);
      return { name: source.name, spdx: source.spdx, ref: source.ref ?? "own", retrievedAt: now.toISOString(), rules: tally.kept, read: tally.read, examples: { upstream: tally.upstream, sampled: tally.sampled }, sha256: sourceDigest(result.files) };
    });
    report.sources = diffSources(previous, listed);
    report.probe = githubTypes === null ? null : probeGithub(githubTypes, kept);
    const entries = fetched.map(({ source, result }) => ({ name: source.name, spdx: source.spdx, licence: result.licence, notice: result.notice }));
    return { shards, manifest: buildManifest({ now, digest: loaded.digest, ruleCount: loaded.ruleCount, sources: listed.filter((source) => !sources.find((item) => item.name === source.name).own), required }), notices: buildNotices(entries), report };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function writeDataset(outDir, dataset) {
  for (const folder of ["shards", "notices"]) {
    rmSync(join(outDir, folder), { recursive: true, force: true });
    mkdirSync(join(outDir, folder), { recursive: true });
  }
  for (const [name, text] of Object.entries(dataset.shards)) writeFileSync(join(outDir, "shards", name), text);
  for (const [name, text] of Object.entries(dataset.notices)) writeFileSync(join(outDir, "notices", name), text);
  writeFileSync(join(outDir, "manifest.json"), `${JSON.stringify(dataset.manifest, null, 2)}\n`);
}

export async function runRefresh({ outDir = DATA_DIR, dryRun = false, ...options }) {
  const dataset = await buildDataset(options);
  if (!dryRun) writeDataset(outDir, dataset);
  return dataset;
}

function parseArgs(argv) {
  const args = { sources: DEFAULT_SOURCES, out: DATA_DIR, dryRun: false };
  for (let at = 0; at < argv.length; at += 1) {
    if (argv[at] === "--sources") args.sources = argv[++at];
    else if (argv[at] === "--out") args.out = argv[++at];
    else if (argv[at] === "--dry-run") args.dryRun = true;
    else return null;
  }
  return args;
}

export async function main(argv = process.argv.slice(2), io = console) {
  const args = parseArgs(argv);
  if (args === null) {
    io.error("usage: npm run secrets:refresh -- [--sources <sources.json>] [--out <dir>] [--dry-run]");
    return 64;
  }
  const { fetchSource, fetchGithubTypes } = await import("./fetch.mjs");
  const read = (name) => {
    try {
      return JSON.parse(readFileSync(join(args.out, name), "utf8"));
    } catch {
      return null;
    }
  };
  const previousShards = readdirSync(join(args.out, "shards")).filter((name) => name === "v0.jsonl");
  const v0 = previousShards.flatMap((name) => readFileSync(join(args.out, "shards", name), "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)));
  try {
    const dataset = await runRefresh({
      outDir: args.out,
      dryRun: args.dryRun,
      sources: JSON.parse(readFileSync(args.sources, "utf8")).sources,
      fetchSource,
      registry: read("prefixes.json")?.prefixes ?? {},
      previous: read("manifest.json"),
      v0,
      githubTypes: await fetchGithubTypes(),
    });
    for (const line of formatReport(dataset.report)) io.log(line);
    io.log(args.dryRun ? "dry run: nothing written" : `wrote ${Object.keys(dataset.shards).length} shards under ${relative(ROOT, args.out)}`);
    return 0;
  } catch (error) {
    if (!(error instanceof RefreshError) && error.name !== "LicenceError") throw error;
    io.error(`refresh refused: ${error.message}`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main();
