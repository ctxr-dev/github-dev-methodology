import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RegistryError, loadRegistry } from "../../core/registry/load.mjs";
import { loadProfiles } from "../../core/registry/profiles.mjs";
import { rowsOf } from "../../core/registry/rows.mjs";
import { resolve } from "../../core/registry/resolve.mjs";

const SKILL = "plugins/calmer/skills/calmer";
const RESOLUTION = "tests/fixtures/resolution";
const TABLES = Object.freeze(["phase1", "phase2", "global-only"]);

function registryProblems(root) {
  try {
    loadRegistry(join(root, SKILL, "assets/registry"));
    return [];
  } catch (error) {
    if (error instanceof RegistryError) return error.problems.map((problem) => `registry: ${problem}`);
    return [`registry: ${error.message}`];
  }
}

function profileProblems(root) {
  try {
    loadProfiles(join(root, SKILL, "assets/profiles"));
    return [];
  } catch (error) {
    return [`profiles: ${error.message}`];
  }
}

function goldenProblems(root) {
  const read = (name) => JSON.parse(readFileSync(join(root, RESOLUTION, name), "utf8"));
  const problems = [];
  const registry = rowsOf(read("registry.json"));
  for (const table of TABLES) {
    for (const entry of read(`${table}.json`).cases) {
      let got;
      try {
        got = resolve(entry.layers, registry, entry.facts, entry.key);
      } catch (error) {
        got = { threw: error.message };
      }
      if (JSON.stringify(got) !== JSON.stringify(entry.expect)) problems.push(`golden ${table}: "${entry.name}" resolved to ${JSON.stringify(got)}, not ${JSON.stringify(entry.expect)}`);
    }
  }
  return problems;
}

async function run(root) {
  const loaded = [...registryProblems(root), ...profileProblems(root)];
  try {
    return [...loaded, ...goldenProblems(root)];
  } catch (error) {
    return [...loaded, `golden tables: ${error.message}`];
  }
}

export const checks = Object.freeze([{ name: "config-registry", run }]);
