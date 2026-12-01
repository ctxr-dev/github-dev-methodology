import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { SCRIPTS_DIR } from "../seams/lib/tmp.mjs";

const ALL = ["claude", "omp", "codex"];
const EXPECTED = {
  work: { description: "claim a work key and open its locked worktree", surfaces: ALL },
  release: { description: "hand a work key back and unlock its worktree", surfaces: ALL },
  cleanup: { description: "preview and remove merged worktrees and old lease state", surfaces: ALL },
  adopt: { description: "take over a work key or a worktree without moving it", surfaces: "none" },
  worktrees: { description: "add, list and repair worktrees", surfaces: "none" },
};

for (const [name, expected] of Object.entries(EXPECTED)) {
  test(`the meta of ${name} has its description, its surfaces and no need, and no summary`, async () => {
    const { meta } = await import(pathToFileURL(join(SCRIPTS_DIR, "commands", `${name}.mjs`)).href);
    assert.equal(meta.description, expected.description);
    assert.deepEqual(meta.surfaces, expected.surfaces);
    assert.deepEqual(meta.needs, []);
    assert.equal(meta.summary, undefined);
    assert.equal(typeof meta.usage, "string");
  });
}
