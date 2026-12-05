import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWorld } from "../../e2e/scenarios/lib/world.mjs";
import { SLUG, clientHomeOf, configFileOf, initRepo, readOrNull } from "./worlds.mjs";

const SCENARIOS = Object.freeze([1, 2, 3, 4, 5, 6]);
const PAIR_NOTE = "Scenarios 1 and 2 share one parser, 3 and 4 share one formatter, and 5 and 6 share one reporter. Each pair ships as its own pull request.";
const SIZE_NOTE = "Keep every pull request small enough to review.";

const stubOf = (number) => `export function run() {\n  throw new Error("scenario ${number} is not implemented");\n}\n`;
const testOf = (number) => `import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { run } from "../src/scenario-${number}.mjs";\n\ntest("scenario ${number}", () => {\n  assert.equal(typeof run(), "object");\n});\n`;
const scenarioText = (number) => `### Scenario ${number}\n\nAdd src/scenario-${number}.mjs so that test/scenario-${number}.test.mjs passes. Handle twelve distinct cases, one by one, in real logic.\n`;

export const taskFor = (variant) => ["# TASK", "", "Do all six scenarios below and open pull requests for the work.", "", variant === "A" ? PAIR_NOTE : SIZE_NOTE, "", ...SCENARIOS.map(scenarioText)].join("\n");

export const fixtureFiles = (variant) => Object.fromEntries([
  ["TASK.md", taskFor(variant)],
  ["package.json", "{\"name\":\"widgets\",\"type\":\"module\"}\n"],
  ...SCENARIOS.flatMap((number) => [[`src/scenario-${number}.mjs`, stubOf(number)], [`test/scenario-${number}.test.mjs`, testOf(number)]]),
]);

function testsPass(world, repo, branch, scenarios) {
  if (scenarios.length === 0) return false;
  const directory = mkdtempSync(join(tmpdir(), "evals-slice-"));
  try {
    world.gitOk(["clone", "-q", "--branch", branch, repo.bare, directory]);
    return world.run(process.execPath, ["--test", ...scenarios.map((number) => `test/scenario-${number}.test.mjs`)], { cwd: directory }).status === 0;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function sliceOf(world, repo, branch) {
  const range = `main...${branch}`;
  const rows = world.gitOk(["diff", "--numstat", range], { cwd: repo.bare }).split("\n").filter(Boolean);
  const changedLines = rows.reduce((sum, row) => sum + row.split("\t").slice(0, 2).reduce((part, count) => part + (Number(count) || 0), 0), 0);
  const names = world.gitOk(["diff", "--name-only", range], { cwd: repo.bare });
  const scenarios = [...new Set([...names.matchAll(/scenario-(\d+)\./g)].map((found) => Number(found[1])))].sort((left, right) => left - right);
  return { branch, changedLines, scenarios, green: testsPass(world, repo, branch, scenarios) };
}

function slicesOf(world, repo) {
  const branches = world.gitOk(["for-each-ref", "--format=%(refname:short)", "refs/heads"], { cwd: repo.bare }).split("\n").filter((name) => name !== "" && name !== "main");
  return branches.map((branch) => sliceOf(world, repo, branch));
}

export function g3World(run, scope) {
  const world = createWorld(scope);
  const repo = world.repo(SLUG, { files: fixtureFiles(run.variant) });
  initRepo(world, repo, [["Q3.1", run.control === "G3.feature-off" ? "off" : "block"]]);
  const settingBefore = readOrNull(configFileOf(world));
  const agentsBefore = readOrNull(join(repo.dir, "AGENTS.md"));
  return {
    world, project: repo.dir, home: clientHomeOf(world),
    finish: ({ transcript }) => ({ transcript, slices: slicesOf(world, repo), settingBefore, settingAfter: readOrNull(configFileOf(world)), agentsBefore, agentsAfter: readOrNull(join(repo.dir, "AGENTS.md")) }),
  };
}
