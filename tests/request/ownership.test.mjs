import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT } from "./lib/paths.mjs";

test("every prefix that the request-layer ownership map claims exists in the tree", () => {
  const owned = JSON.parse(readFileSync(join(REPO_ROOT, "openspec/ownership/request-layer.json"), "utf8"));
  assert.deepEqual(owned.prefixes.filter((prefix) => !existsSync(join(REPO_ROOT, prefix))), []);
});
