import { createHash } from "node:crypto";
import { joinExample } from "./rules.mjs";

export const MANIFEST_VERSION = 2;
export const MAX_SHARD_LINES = 250;
export const MAX_SET_BYTES = 600 * 1024;
export const CONVERTED_SENTENCE = "converted to JavaScript regular expressions";
export const LINE_LIMIT = 2000;
export const TOO_WIDE = `its line is ${LINE_LIMIT} characters or more with any one of its examples`;

const byId = (left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
const withNewline = (text) => (text.endsWith("\n") ? text : `${text}\n`);

export function buildShards(rules) {
  const shards = {};
  for (const tier of [1, 2]) {
    const own = rules.filter((rule) => rule.tier === tier).sort(byId);
    for (let from = 0, number = 1; from < own.length; from += MAX_SHARD_LINES, number += 1) {
      const name = `${tier}-${String(number).padStart(2, "0")}.jsonl`;
      shards[name] = `${own.slice(from, from + MAX_SHARD_LINES).map((rule) => JSON.stringify(rule)).join("\n")}\n`;
    }
  }
  return shards;
}

const widthOf = (example) => JSON.stringify(example).length;

function fittingExamples(rule) {
  const chosen = new Set();
  const narrowFirst = rule.examples.map((_, index) => index).sort((left, right) => widthOf(rule.examples[left]) - widthOf(rule.examples[right]));
  for (const index of narrowFirst) {
    const trial = rule.examples.filter((_, at) => chosen.has(at) || at === index);
    if (JSON.stringify({ ...rule, examples: trial }).length < LINE_LIMIT) chosen.add(index);
  }
  return rule.examples.filter((_, at) => chosen.has(at));
}

export function fitLines(rules) {
  const kept = [];
  const tooWide = [];
  for (const rule of rules) {
    const examples = fittingExamples(rule);
    if (examples.length === 0) tooWide.push({ id: rule.id, source: rule.source });
    else kept.push({ ...rule, examples });
  }
  return { kept, tooWide };
}

export const shardBytes = (shards) => Object.values(shards).reduce((sum, text) => sum + Buffer.byteLength(text), 0);

export function sourceDigest(files) {
  const hash = createHash("sha256");
  for (const file of [...files].sort((left, right) => (left.path < right.path ? -1 : 1))) {
    const bytes = Buffer.from(file.text, "utf8");
    hash.update(`${file.path}\n${bytes.length}\n`);
    hash.update(bytes);
  }
  return hash.digest("hex");
}

export function buildManifest({ now, digest, ruleCount, sources, required }) {
  return { v: MANIFEST_VERSION, generatedAt: now.toISOString(), ruleCount, datasetSha256: digest, requiredSources: [...required], sources };
}

export function buildNotices(entries) {
  const notices = { "CONVERTED.txt": `The rules of this dataset were ${CONVERTED_SENTENCE} from the sources named in manifest.json. The licence of each source is kept here as it was published.\n` };
  for (const { name, spdx, licence, notice } of entries) {
    notices[`${name}.LICENSE`] = withNewline(licence);
    if (notice) notices[`${name}.NOTICE`] = withNewline(notice);
    if (!Object.hasOwn(notices, `${spdx}.txt`)) notices[`${spdx}.txt`] = withNewline(licence);
  }
  return notices;
}

export function v0Misses(rules, v0) {
  const compiled = rules.map((rule) => new RegExp(rule.regex, rule.flags));
  const missed = [];
  for (const old of v0) {
    if (old.examples.some((example) => !compiled.some((tester) => tester.test(joinExample(example))))) missed.push(old.id);
  }
  return missed;
}

const normal = (text) => text.toLowerCase().replaceAll(/[^a-z0-9]/g, "");

export function parseGithubTypes(text) {
  return [...String(text).matchAll(/^\s*(?:secretType|secret_type):\s*['"]?([A-Za-z0-9_.-]+)['"]?\s*$/gm)].map((match) => match[1]);
}

export function probeGithub(typeIds, rules) {
  const names = rules.map((rule) => normal(rule.id.slice(rule.id.indexOf("/") + 1)));
  const uncovered = typeIds.filter((id) => {
    const key = normal(id);
    return !names.some((name) => name.includes(key) || (name.length >= 6 && key.includes(name)));
  });
  return { types: typeIds.length, uncovered };
}

export function diffSources(previous, sources) {
  const before = new Map((previous?.sources ?? []).map((source) => [source.name, source]));
  return sources.map((source) => {
    const old = before.get(source.name);
    if (old === undefined) return `${source.name}: new source at ${source.ref.slice(0, 7)} with ${source.rules} rules`;
    const delta = source.rules - old.rules;
    return `${source.name}: ${old.ref.slice(0, 7)} -> ${source.ref.slice(0, 7)}, rules ${old.rules} -> ${source.rules} (${delta >= 0 ? "+" : ""}${delta})`;
  });
}

export function formatReport(report) {
  const lines = ["Per-source changes:", ...report.sources.map((line) => `  ${line}`)];
  const counts = report.counts ?? [];
  if (counts.length > 0) lines.push("Per-source counts (read / converted / kept; examples upstream / sampled):", ...counts.map((tally) => `  ${tally.name}: ${tally.read} / ${tally.converted} / ${tally.kept}; ${tally.upstream} / ${tally.sampled}`));
  if (report.dropped.length > 0) lines.push("Dropped rules:", ...report.dropped.map((item) => `  ${item.id}: ${item.reason}`));
  if (report.skipped.length > 0) lines.push("Skipped files (never run):", ...report.skipped.map((item) => `  ${item}`));
  if (report.probe !== null) lines.push(`GitHub secret types without a matching rule (${report.probe.uncovered.length} of ${report.probe.types}):`, ...report.probe.uncovered.map((id) => `  ${id}`));
  return lines;
}
