import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const MAP = "openspec/ownership/config-registry.json";

test("every prefix of the ownership map of config-registry names a path that exists", () => {
  const { prefixes } = JSON.parse(readFileSync(MAP, "utf8"));
  assert.ok(prefixes.length > 0);
  assert.deepEqual(prefixes.filter((prefix) => !existsSync(prefix)), []);
});
