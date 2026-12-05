import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT } from "./lib/paths.mjs";

const OWNERSHIP = join(REPO_ROOT, "openspec", "ownership", "status-context-split.json");

test("every prefix the ownership map of this change names exists in the repository", () => {
  const { prefixes } = JSON.parse(readFileSync(OWNERSHIP, "utf8"));
  const missing = prefixes.filter((prefix) => !existsSync(join(REPO_ROOT, prefix)));
  assert.deepEqual(missing, []);
});

test("the ownership map no longer promises a sink file or a fixture folder that this change never had", () => {
  const { prefixes } = JSON.parse(readFileSync(OWNERSHIP, "utf8"));
  assert.equal(prefixes.some((prefix) => prefix.includes("assets/sinks/status-context-split")), false);
  assert.equal(prefixes.includes("tests/fixtures/status"), false);
});
