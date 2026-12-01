import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MIN_RULES, loadRules } from "./rules-core.mjs";

export const CONTRACT_ID = "secrets.pattern-data";
export const REQUIRED_SOURCES = Object.freeze(["betterleaks", "gitleaks", "kingfisher", "titus", "nosey-parker", "trivy", "secretlint", "veles", "credsweeper", "security-utilities"]);
export const WARN_AGE_DAYS = 60;
export const LOUD_AGE_DAYS = 120;
export const RELEASE_MAX_AGE_DAYS = 60;
const DAY_MS = 86_400_000;

export function readCopy(dir, read = readFileSync) {
  return JSON.parse(String(read(join(dir, "copy.json")))).texts;
}

export function fill(template, values) {
  return template.replaceAll(/\{(\w+)\}/g, (whole, name) => (name in values ? String(values[name]) : whole));
}

export function readManifest(dir, read = readFileSync) {
  try {
    return JSON.parse(String(read(join(dir, "manifest.json"))));
  } catch {
    return null;
  }
}

export function ageInDays(manifest, now = Date.now()) {
  const made = Date.parse(manifest?.generatedAt);
  return Number.isFinite(made) ? Math.floor((now - made) / DAY_MS) : null;
}

function sourceProblems(manifest) {
  const listed = new Set((manifest.sources ?? []).map((source) => source?.name));
  const declared = new Set(manifest.requiredSources ?? []);
  const lacking = REQUIRED_SOURCES.filter((name) => !declared.has(name) || !listed.has(name));
  return lacking.length === 0 ? [] : [`required sources are missing: ${lacking.join(", ")}`];
}

function ageWarnings(ageDays, texts) {
  if (ageDays === null || ageDays < WARN_AGE_DAYS) return [];
  const message = fill(texts.staleData, { days: ageDays });
  return [{ level: ageDays >= LOUD_AGE_DAYS ? "loud" : "warn", message }];
}

export function patternDataStatus({ dir, now = Date.now(), read = readFileSync, minRules = MIN_RULES, texts = readCopy(dir, read) }) {
  const loaded = loadRules({ dir, read, minRules, requireManifest: true });
  const manifest = readManifest(dir, read);
  const problems = [...loaded.problems, ...(manifest === null ? [] : sourceProblems(manifest))];
  const ageDays = manifest === null ? null : ageInDays(manifest, now);
  return {
    id: CONTRACT_ID,
    kind: "data",
    ok: problems.length === 0,
    problems,
    ruleCount: loaded.ruleCount,
    generatedAt: manifest?.generatedAt ?? null,
    ageDays,
    warnings: ageWarnings(ageDays, texts),
  };
}
