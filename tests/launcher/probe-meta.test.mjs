import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { SCRIPTS_DIR } from "../seams/lib/tmp.mjs";

test("the probe meta has its description, no surface and no need, and no summary", async () => {
  const { meta } = await import(pathToFileURL(join(SCRIPTS_DIR, "commands", "probe.mjs")).href);
  assert.equal(meta.description, "A no-op that the hook always denies, to prove that the client obeys a deny");
  assert.equal(meta.summary, undefined);
  assert.equal(meta.surfaces, "none");
  assert.deepEqual(meta.needs, []);
  assert.deepEqual(meta.canary, { args: [] });
});
