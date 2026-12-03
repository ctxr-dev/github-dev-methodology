import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { checks } from "../../plugins/calmer/skills/calmer/scripts/commands/validate-release/secrets-controls.mjs";
import { patternDataStatus } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { DAY, NOW, dataDirWith, tempDir } from "./controls/helpers.mjs";

const status = (options, extra = {}) => patternDataStatus({ dir: dataDirWith(options), now: NOW, minRules: 1, ...extra });

test("the contract passes on a manifest that equals the data", () => {
  const result = status();
  assert.deepEqual([result.id, result.kind, result.ok, result.problems, result.warnings], ["secrets.pattern-data", "data", true, [], []]);
});

test("a manifest hash that differs, a missing required source and too few rules fail", () => {
  assert.match(status({ patch: { datasetSha256: "0".repeat(64) } }).problems.join(), /datasetSha256/);
  const lacking = status({ patch: { requiredSources: ["gitleaks"] } });
  assert.equal(lacking.ok, false);
  assert.match(lacking.problems.join(), /betterleaks/);
  const few = patternDataStatus({ dir: dataDirWith({ onlyShard: "1-01.jsonl" }), now: NOW });
  assert.equal(few.ok, false);
  assert.match(few.problems.join(), /fewer than 1000 rules/);
});

test("age is a warning at 60 days and a loud one at 120 and never a failure", () => {
  assert.deepEqual(status({ ageDays: 59 }).warnings, []);
  const old = status({ ageDays: 90 });
  assert.equal(old.ok, true);
  assert.deepEqual(old.warnings.map((warning) => warning.level), ["warn"]);
  assert.match(old.warnings[0].message, /90 days old/);
  const loud = status({ ageDays: 130 });
  assert.equal(loud.ok, true);
  assert.deepEqual(loud.warnings.map((warning) => warning.level), ["loud"]);
});

function releaseRoot(ageDays, required = true) {
  const root = tempDir("release");
  const skill = join(root, "plugins", "calmer", "skills", "calmer");
  const dir = join(skill, "assets", "data", "secrets");
  mkdirSync(dir, { recursive: true });
  mkdirSync(join(skill, "scripts", "core", "secrets"), { recursive: true });
  writeFileSync(join(skill, "scripts", "core", "secrets", "index.mjs"), `const REQUIRE_MANIFEST = ${required};\n`);
  if (ageDays !== null) writeFileSync(join(dir, "manifest.json"), JSON.stringify({ generatedAt: new Date(NOW - ageDays * DAY).toISOString() }));
  return root;
}

test("validate release refuses data older than 60 days and names the age", () => {
  const [check] = checks;
  assert.deepEqual(check.run(releaseRoot(59), NOW), []);
  assert.match(check.run(releaseRoot(70), NOW).join(), /70 days old/);
  assert.match(check.run(releaseRoot(null), NOW).join(), /no readable manifest/);
  assert.deepEqual(check.run(releaseRoot(null, false), NOW), []);
  assert.match(check.run(releaseRoot(70, false), NOW).join(), /70 days old/);
});
