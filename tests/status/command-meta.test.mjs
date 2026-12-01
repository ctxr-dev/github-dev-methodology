import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./lib/paths.mjs";

const ALL = ["claude", "omp", "codex"];
const EXPECTED = {
  status: { description: "show which work needs you, which waits and which an agent holds", surfaces: ALL },
  split: { description: "print a plan that splits a big change into pull requests that fit the size limit", surfaces: ALL },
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
