import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO } from "../tools/classify-operations.mjs";

const SCRIPTS = join(REPO, "plugins/calmer/skills/calmer/scripts");
const GROUP_ID_PATTERN = "[a-z]+@[A-Za-z0-9._-]+";
const OWNER = join("core", "drift", "state.mjs");

const modulesHolding = (text) => readdirSync(SCRIPTS, { recursive: true })
  .filter((path) => path.endsWith(".mjs"))
  .filter((path) => readFileSync(join(SCRIPTS, path), "utf8").includes(text));

test("the pattern of a drift group id is written once, in the drift state, and every other module imports it", () => {
  assert.deepEqual(modulesHolding(GROUP_ID_PATTERN), [OWNER]);
});

test("the contribute reader of a drift report and the drift command both import the shared pattern", () => {
  const importers = modulesHolding('import { GROUP_ID } from "').concat(modulesHolding("GROUP_ID, ")).sort();
  assert.ok(importers.includes(join("core", "contribute", "from-drift.mjs")), importers.join("\n"));
  assert.ok(importers.includes(join("commands", "drift.mjs")), importers.join("\n"));
});
