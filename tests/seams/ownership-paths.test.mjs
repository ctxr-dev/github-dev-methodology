import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { loadOwnership } from "../tools/openspec/lib/ownership.mjs";
import { REPO_ROOT } from "./lib/tmp.mjs";

const missingPrefixes = (root, prefixes) => prefixes.filter((prefix) => !existsSync(join(root, prefix)));

test("every prefix that core-seams owns names a path that exists", async () => {
  const { changes } = await loadOwnership(REPO_ROOT);
  assert.deepEqual(missingPrefixes(REPO_ROOT, changes.get("core-seams").prefixes), []);
});

test("a prefix that names nothing is reported and a prefix that names a file or a folder is not", () => {
  const prefixes = ["plugins/calmer/skills/calmer/scripts/core/ports.mjs", "plugins/calmer/skills/calmer/scripts/core", "plugins/calmer/skills/calmer/scripts/providers/github/queries.mjs"];
  assert.deepEqual(missingPrefixes(REPO_ROOT, prefixes), ["plugins/calmer/skills/calmer/scripts/providers/github/queries.mjs"]);
});
