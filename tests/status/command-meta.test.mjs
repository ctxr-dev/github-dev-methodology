import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT, load, readJson } from "./lib/paths.mjs";

const ALL = ["claude", "omp", "codex"];
const EXPECTED = {
  status: { description: "show which work needs you, which waits and which an agent holds", surfaces: ALL },
  split: { description: "print a plan that groups the scenarios of a task into slices", surfaces: ALL },
};

for (const [name, expected] of Object.entries(EXPECTED)) {
  test(`the meta of ${name} has its description, its surfaces and no need, and no summary`, async () => {
    const { meta } = await load(`commands/${name}.mjs`);
    assert.equal(meta.description, expected.description);
    assert.deepEqual(meta.surfaces, expected.surfaces);
    assert.deepEqual(meta.needs, []);
    assert.equal(meta.summary, undefined);
    assert.equal(typeof meta.usage, "string");
  });
}

test("calmer split promises a grouping of scenarios and no size limit, in the command and in each generated surface", async () => {
  const { meta } = await load("commands/split.mjs");
  assert.match(meta.description, /scenarios/);
  assert.doesNotMatch(meta.description, /size|limit|fit/i);
  const sentence = `${meta.description[0].toUpperCase()}${meta.description.slice(1)}.`;
  for (const path of ["plugins/calmer/commands/split.md", "plugins/calmer/skills/calmer-split/SKILL.md"]) {
    assert.ok(readFileSync(join(REPO_ROOT, path), "utf8").includes(sentence), path);
  }
  const entry = readJson("plugins/calmer/commands/omp.json").commands.find((candidate) => candidate.name === "calmer-split");
  assert.equal(entry.description, sentence);
});
