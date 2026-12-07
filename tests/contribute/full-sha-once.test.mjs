import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { FULL_SHA } from "../../plugins/calmer/skills/calmer/scripts/core/merge/judge.mjs";
import { REPO } from "../tools/classify-operations.mjs";

const SCRIPTS = join(REPO, "plugins/calmer/skills/calmer/scripts");
const SHA_PATTERN = "[0-9a-f]{40}|[0-9a-f]{64}";
const OWNER = join("core", "merge", "judge.mjs");

test("the pattern of a full commit sha is written once, in the merge judge, and every other module imports it", () => {
  const copies = readdirSync(SCRIPTS, { recursive: true })
    .filter((path) => path.endsWith(".mjs"))
    .filter((path) => readFileSync(join(SCRIPTS, path), "utf8").includes(SHA_PATTERN));
  assert.deepEqual(copies, [OWNER]);
});

test("the shared pattern takes a 40 or 64 digit lowercase hex sha and nothing else", () => {
  assert.equal(FULL_SHA.test("a".repeat(40)), true);
  assert.equal(FULL_SHA.test("b".repeat(64)), true);
  assert.equal(FULL_SHA.test("a".repeat(39)), false);
  assert.equal(FULL_SHA.test("A".repeat(40)), false);
});
