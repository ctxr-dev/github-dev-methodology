import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./lib/load.mjs";

const EXPECTED = {
  plan: { description: "turn an approved plan into GitHub issues", surfaces: ["claude", "omp", "codex"] },
  validate: { description: "check issues, the issue tree and the label set", surfaces: "none" },
  iterations: { description: "add iterations to a project field, after a preview and the owner's confirmation", surfaces: "none" },
};

for (const [name, expected] of Object.entries(EXPECTED)) {
  test(`the meta of ${name} has its description, its surfaces and the GitHub need, and no summary`, async () => {
    const { meta } = await load(`commands/${name}.mjs`);
    assert.equal(meta.description, expected.description);
    assert.deepEqual(meta.surfaces, expected.surfaces);
    assert.deepEqual(meta.needs, ["github"]);
    assert.equal(meta.summary, undefined);
    assert.equal(typeof meta.usage, "string");
  });
}
