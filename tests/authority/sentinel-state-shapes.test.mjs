import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { homeHoldsSettings } from "../../plugins/calmer/skills/calmer/scripts/core/authority/sentinel-state.mjs";

test("a home that is a regular file holds no settings and raises no error", (t) => {
  const folder = tmpDir(t, "sentinel-file-");
  const file = join(folder, "home");
  writeFileSync(file, "x");
  assert.equal(homeHoldsSettings(file), false);
});

test("a repos entry that is a regular file holds no settings", (t) => {
  const home = tmpDir(t, "sentinel-repos-file-");
  writeFileSync(join(home, "repos"), "x");
  assert.equal(homeHoldsSettings(home), false);
});
