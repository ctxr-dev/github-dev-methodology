import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RELEASE_MAX_AGE_DAYS, ageInDays, readManifest } from "../../core/secrets/status.mjs";

const SKILL = "plugins/calmer/skills/calmer";
const REQUIRED_FLAG = /\bREQUIRE_MANIFEST\s*=\s*true\b/;

function manifestRequired(root) {
  try {
    return REQUIRED_FLAG.test(readFileSync(join(root, SKILL, "scripts/core/secrets/index.mjs"), "utf8"));
  } catch {
    return false;
  }
}

function ageProblems(root, now) {
  const manifest = readManifest(join(root, SKILL, "assets/data/secrets"), readFileSync);
  if (manifest === null) return manifestRequired(root) ? ["the pattern data has no readable manifest.json: run npm run secrets:refresh"] : [];
  const days = ageInDays(manifest, now);
  if (days === null) return ["the pattern data manifest has no usable generatedAt"];
  return days > RELEASE_MAX_AGE_DAYS ? [`the pattern data is ${days} days old; a release needs data at most ${RELEASE_MAX_AGE_DAYS} days old: run npm run secrets:refresh`] : [];
}

export const checks = [{ name: "secrets pattern data age", run: (root, now = Date.now()) => ageProblems(root, now) }];
